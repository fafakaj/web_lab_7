"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AUDIT_ACTIONS, describeEntry, formatDateTime, sourceName } from "@/lib/auditFormat.js";
import { matchesAudit } from "@/lib/auditParams.js";
import { useAuditEntries } from "./RealtimeProvider.js";

// Таблица журнала. На первой странице новые записи добавляются сверху сразу, как приходят
export default function AuditTable({ initial, params, live, compact = false }) {
    const [entries, setEntries] = useState(initial);
    const [fresh, setFresh] = useState([]);

    useEffect(() => {
        setEntries(initial);
        setFresh([]);
    }, [initial]);

    useAuditEntries((incoming) => {
        if (!live) {
            return;
        }
        const matched = incoming.filter((entry) => matchesAudit(entry, params));
        if (matched.length === 0) {
            return;
        }
        setEntries((current) => {
            const known = new Set(current.map((entry) => entry.seq));
            const added = matched.filter((entry) => !known.has(entry.seq)).reverse();
            return [...added, ...current].slice(0, params.size);
        });
        setFresh((current) => [...current, ...matched.map((entry) => entry.seq)]);
    });

    if (entries.length === 0) {
        return <p>Записей нет.</p>;
    }

    return (
        <table className="audit-table">
            <thead>
                <tr>
                    <th>Время</th>
                    <th>Пользователь</th>
                    <th>Действие</th>
                    {!compact && <th>Студент</th>}
                    <th>Подробности</th>
                    <th>Источник</th>
                </tr>
            </thead>
            <tbody>
                {entries.map((entry) => (
                    <tr key={entry.seq} className={fresh.includes(entry.seq) ? "audit-fresh" : undefined}>
                        <td data-label="Время">{formatDateTime(entry.at)}</td>
                        <td data-label="Пользователь">{entry.actor}</td>
                        <td data-label="Действие">{AUDIT_ACTIONS[entry.action] ?? entry.action}</td>
                        {!compact && (
                            <td data-label="Студент">
                                {entry.isu_id
                                    ? <Link href={`/students/${entry.isu_id}`}>{entry.full_name ?? entry.isu_id} ({entry.isu_id})</Link>
                                    : "—"}
                            </td>
                        )}
                        <td data-label="Подробности">
                            {describeEntry(entry).map((line) => <div key={line}>{line}</div>)}
                        </td>
                        <td data-label="Источник">{sourceName(entry.source)}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
