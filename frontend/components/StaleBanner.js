"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { isStudentEntry } from "@/lib/auditFormat.js";
import { useAuditEntries } from "./RealtimeProvider.js";

// Плашка «Данные изменились» на списке (isu не задан — любое изменение) и в досье (isu задан).
// Страница сама не перерисовывается, чтобы таблица не прыгала под курсором: обновляет пользователь.
// Кеш Next к этому моменту уже сброшен Node-сервисом, поэтому «Обновить» покажет свежие данные
export default function StaleBanner({ isu = null, onRefresh }) {
    const [error, setError] = useState("");
    const pathname = usePathname();
    const search = useSearchParams().toString();
    const [change, setChange] = useState(null);
    const [pending, startTransition] = useTransition();

    useAuditEntries((entries, foreign) => {
        const relevant = foreign.filter((entry) => isStudentEntry(entry) && (!isu || entry.isu_id === isu));
        if (relevant.length > 0) {
            const last = relevant.at(-1);
            setChange((current) => ({ entry: last, count: (current?.count ?? 0) + relevant.length }));
        }
    });

    // Сменились фильтры или страница — загружены свежие данные
    useEffect(() => setChange(null), [pathname, search]);

    if (!change) {
        return null;
    }

    const { entry, count } = change;
    if (isu && entry.action === "deleted") {
        return (
            <p className="stale-banner" role="alert">
                Студент удалён пользователем {entry.actor}. <Link href="/students">К списку</Link>
            </p>
        );
    }

    function refresh() {
        startTransition(async () => {
            try {
                await onRefresh();
                setError("");
                setChange(null);
            } catch (failure) { setError(failure.message); }
        });
    }

    return (
        <p className="stale-banner" role="status">
            {isu ? `Данные студента изменены пользователем ${entry.actor}.` : `Данные изменились (изменений: ${count}, последнее — от ${entry.actor}).`}
            {" "}
            {error && <span role="alert">{error} </span>}
            <button type="button" onClick={refresh} disabled={pending}>{pending ? "Обновление…" : "Обновить"}</button>
        </p>
    );
}
