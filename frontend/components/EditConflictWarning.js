"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { describeChanges, formatDateTime } from "@/lib/auditFormat.js";
import { useAuditEntries } from "./RealtimeProvider.js";

// Конфликт состояний при редактировании: пока форма открыта, студента изменил или удалил кто-то другой.
// Сохранение перезапишет чужие правки — предупреждаем и даём загрузить свежие данные в форму
export default function EditConflictWarning({ isu, onReload }) {
    const [error, setError] = useState("");
    const [entry, setEntry] = useState(null);
    const [pending, startTransition] = useTransition();

    useAuditEntries((entries, foreign) => {
        const last = foreign.filter((item) => item.isu_id === isu && item.action !== "created").at(-1);
        if (last) {
            setEntry(last);
        }
    });

    if (!entry) {
        return null;
    }

    if (entry.action === "deleted") {
        return (
            <div className="conflict-warning" role="alert">
                <p>Пока вы редактировали, студент удалён пользователем {entry.actor} ({formatDateTime(entry.at)}). Сохранить изменения не получится.</p>
                <p><Link href="/students">К списку студентов</Link></p>
            </div>
        );
    }

    function reload() {
        startTransition(async () => {
            try {
                await onReload();
                setEntry(null);
                setError("");
            } catch (failure) { setError(failure.message); }
        });
    }

    return (
        <div className="conflict-warning" role="alert">
            <p>
                Пока вы редактировали, данные студента изменены пользователем {entry.actor} ({formatDateTime(entry.at)}).
                Если сохранить форму, эти изменения будут перезаписаны.
            </p>
            <ul>
                {describeChanges(entry).map((line) => <li key={line}>{line}</li>)}
            </ul>
            <p>
                {error && <span role="alert">{error} </span>}
                <button type="button" onClick={reload} disabled={pending}>
                    {pending ? "Загрузка…" : "Загрузить новые данные (ваши правки пропадут)"}
                </button>
            </p>
        </div>
    );
}
