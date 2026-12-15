"""Print a Markdown comparison from the saved runs. Does not read the Telegram export."""

import argparse
import hashlib
import json
from pathlib import Path
from statistics import mean

METHODS = ("fixed700", "offers")
JUDGE = "qwen2.5:3b"
EMBED = "qwen3-embedding:0.6b"
METRICS = {
    "precision": "ID-based Context Precision",
    "recall": "ID-based Context Recall",
    "faithfulness": "Faithfulness",
    "relevancy": "Answer Relevancy",
    "factual_f1": "Factual Correctness F1",
}
GROUPS = {
    "список": "Несколько товаров",
    "обычное": "Один товар",
    "уточнение": "Уточнения продавца",
    "контроль": "Контрольные вопросы",
    "новые": "Новая часть архива",
    "длинные": "Вопросы по длинным объявлениям",
}


def sample_key(row):
    fields = ("question", "price", "pairs", "answer", "contexts", "contextIds")
    data = [JUDGE, EMBED, *(row[field] for field in fields)]
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def count(value):
    return f"{value:,}".replace(",", " ")


def number(x, digits=3):
    return f"{x:.{digits}f}".replace(".", ",")


def comparison(folder):
    def read(name):
        return json.loads((folder / (name + ".json")).read_text())

    report = read("summary")
    runs = [read(m) for m in METHODS]
    metrics = [read("ragas-" + m) for m in METHODS]
    info = [report["strategies"][m] for m in METHODS]
    n = len(runs[0])
    if (
        not n
        or any(len(rows) != n for rows in runs + metrics)
        or any(t["n"] != n for t in info)
    ):
        raise ValueError(
            "Неполный прогон. Нужны ответы и оценки обеих версий на всех вопросах."
        )
    for i, (a, b) in enumerate(zip(*runs), 1):
        if any(
            a[k] != b[k] for k in ("question", "price", "pairs", "keyword", "group")
        ):
            raise ValueError(f"Разные эталоны на вопросе {i}")
        for scores, record in zip(metrics, (a, b)):
            if scores[i - 1]["n"] != i or scores[i - 1]["sample"] != sample_key(record):
                raise ValueError(f"Оценка относится к другому прогону на вопросе {i}")
    active = info[0]["active"]
    if (
        any(item["active"]["model"] != EMBED for item in info)
        or report["chatModel"] != JUDGE
        or report["k"] != 5
        or report["filters"] != {"price": True}
    ):
        raise ValueError("Проверьте модели, фильтры и число результатов")

    def hits(r):
        return sum(x["correct"] for x in r)

    def ratio(count):
        return f"{count}/{n} ({number(count * 100 / n, 1)} %)"

    def table(title):
        return [f"| {title} | До · 700 | После · по товарам |", "|---|---:|---:|"]

    def row(label, values):
        left, right = values
        return f"| {label} | {left} | {right} |"

    before, after = map(hits, runs)
    gains = sum(not a["correct"] and b["correct"] for a, b in zip(*runs))
    losses = sum(a["correct"] and not b["correct"] for a, b in zip(*runs))
    lines = [
        "# RAG барахолки · сравнение на полном экспорте",
        "",
        (
            f"**Верная цена с точной цитатой — {ratio(before)} → {ratio(after)}. "
            f"Разница {number((after - before) * 100 / n, 1)} п. п.**"
        ),
        "",
        f"Стало лучше — {gains} · стало хуже — {losses} · без изменения оценки — {n - gains - losses}.",
        "",
        (
            f"Архив {active['first']} — {active['last']} · {count(active['raw'])} записей · "
            f"{count(active['count'])} текстовых сообщений · общий набор из {n} вопросов о цене · топ-5 с фильтром «С ценой»."
        ),
        "",
        (
            f"- **До** — {count(info[0]['active']['total'])} фрагментов. Сообщения делятся на части до 700 символов "
            "без перекрытия, по возможности на пробеле или переносе строки. Цена определяется для всего сообщения."
        ),
        (
            f"- **После** — {count(info[1]['active']['total'])} позиций. Отдельный товар хранится целиком "
            "вместе с ценой и уточнениями продавца. Повторные публикации учитываются при выборе источника."
        ),
        "",
        *table("Проверка по эталону"),
        row("Товар на первом месте · Hit@1", (t["top1"] for t in info)),
        row("Товар в пятёрке · Hit@5", (t["hit5"] for t in info)),
        row("Средний обратный ранг · MRR@5", (number(t["mrr5"]) for t in info)),
        row("Товар и цена во всей пятёрке", (t["coverage5"] for t in info)),
        row("Товар и цена в одной позиции в пятёрке", (t["evidence5"] for t in info)),
        row("**Верная цена и источник**", (f"**{ratio(hits(r))}**" for r in runs)),
        "",
        *table("Ragas · среднее по парным оценкам"),
    ]
    for key, label in METRICS.items():
        pairs = [
            (a[key], b[key]) for a, b in zip(*metrics) if None not in (a[key], b[key])
        ]
        if len(pairs) != n:
            label += f" ({len(pairs)}/{n})"
        lines.append(
            row(label, (number(mean(v)) for v in zip(*pairs)) if pairs else ("—", "—"))
        )
    lines.extend(["", *table("Верная цена и источник по группам")])
    for key, label in GROUPS.items():
        groups = [[x for x in r if x["group"] == key] for r in runs]
        if groups[0]:
            lines.append(row(label, (f"{hits(g)}/{len(g)}" for g in groups)))
    lines.extend(
        [
            "",
            (
                f"Обе версии используют `{active['model']}` и `{report['chatModel']}`. "
                "Лимит 700 воспроизведён для опыта. В прежнем коде стояло 900. Сравнение охватывает весь процесс поиска и ответа."
            ),
            "",
            (
                "Ragas 0.4.4 проверяет ID сообщений. Три оценки текста выставляет та же локальная модель, "
                "которая выбирает ответ. Эталон F1 содержит только цену. [Методика и отдельная проверка лимита](Защита-RAG.md)."
            ),
        ]
    )
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    print(comparison(parser.parse_args().folder))
