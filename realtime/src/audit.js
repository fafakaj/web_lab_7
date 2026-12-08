import { createReadStream } from "node:fs";
import { mkdir, open } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";

export const ACTIONS = ["created", "updated", "deleted", "import", "export"];

// Журнал действий со студентами: файл audit.jsonl, одна JSON-запись на строку, только дописывание.
// Лежит в docker-томе, поэтому переживает перезапуск сервиса. В памяти — копия для быстрого поиска.
//
// Запись: { seq, id, at, actor, action, isu_id, full_name, source, changes, summary }
//   seq     — порядковый номер в журнале, по нему клиент догоняет пропущенное после переподключения
//   id      — event_id из Java (или id задания импорта/экспорта): повторная доставка не создаёт дубль
//   changes — для изменения: [{ field, before, after }] только по изменённым полям
//   summary — для импорта и экспорта: итоги задания
class AuditLog {
    entries = [];
    ids = new Set();
    file = null;
    queue = Promise.resolve();

    get lastSeq() {
        return this.entries.at(-1)?.seq ?? 0;
    }

    async open(dir) {
        await mkdir(dir, { recursive: true });
        const path = join(dir, "audit.jsonl");
        this.file = await open(path, "a");

        // Построчное чтение потоком: файл не загружается в память целиком одной строкой
        const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
        let broken = 0;
        for await (const line of lines) {
            if (!line.trim()) {
                continue;
            }
            try {
                const entry = JSON.parse(line);
                this.entries.push(entry);
                this.ids.add(entry.id);
            } catch {
                // Недописанная строка после аварийной остановки — пропускаем, остальные записи целы
                broken += 1;
            }
        }
        console.log(`Журнал: ${this.entries.length} записей из ${path}` + (broken ? `, пропущено повреждённых строк: ${broken}` : ""));
    }

    // Записи без seq. Возвращает только новые (повторы по id отброшены) — уже с seq.
    // Promise разрешается после fsync: только тогда Java получит подтверждение доставки
    append(items) {
        const task = this.queue.then(async () => {
            const fresh = [];
            for (const item of items) {
                if (this.ids.has(item.id)) {
                    continue;
                }
                this.ids.add(item.id);
                fresh.push({ seq: this.lastSeq + fresh.length + 1, ...item });
            }
            if (fresh.length === 0) {
                return fresh;
            }
            try {
                await this.file.write(fresh.map((entry) => JSON.stringify(entry) + "\n").join(""));
                await this.file.datasync();
            } catch (error) {
                fresh.forEach((entry) => this.ids.delete(entry.id));
                throw error;
            }
            this.entries.push(...fresh);
            return fresh;
        });
        this.queue = task.catch(() => null);
        return task;
    }

    // Новые сверху. Фильтры: isu_id, action, actor; страницы как у списка студентов
    list({ isu_id, action, actor, page = 1, size = 20 } = {}) {
        const matched = [];
        for (let i = this.entries.length - 1; i >= 0; i--) {
            const entry = this.entries[i];
            if ((!isu_id || entry.isu_id === isu_id) && (!action || entry.action === action)
                && (!actor || entry.actor === actor)) {
                matched.push(entry);
            }
        }
        const items = matched.slice((page - 1) * size, page * size);
        return { items, page, size, total: matched.length, last_seq: this.lastSeq };
    }

    since(seq, limit) {
        const start = this.entries.findIndex((entry) => entry.seq > seq);
        return start < 0 ? [] : this.entries.slice(start).slice(-limit);
    }

    countSince(seq, predicate) {
        return this.since(seq, Infinity).filter(predicate).length;
    }

    async close() {
        await this.queue;
        await this.file?.close();
    }
}

export const audit = new AuditLog();
