"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ErrorMessage from "./ErrorMessage.js";
import LinkPending from "./LinkPending.js";
import { useRealtime } from "./RealtimeProvider.js";

// Кнопки «Изменить» и «Удалить» с подтверждением. backToList — после удаления перейти к списку (со страницы досье)
export default function DeleteStudent({ isu, backToList = false, onDeleted }) {
    const [confirming, setConfirming] = useState(false);
    const [error, setError] = useState(null);
    const [pending, startTransition] = useTransition();
    const realtime = useRealtime();

    const router = useRouter();
    function handleDelete() {
        realtime?.markOwnChange(isu);
        startTransition(async () => {
            try {
                if (realtime.status !== "online") throw Error("Нет связи с сервером");
                await realtime.client.request("student.delete", {isu});
            } catch (error) {
                if (error.status !== 404) { setError(error); setConfirming(false); return; }
            }
            if (backToList) {
                router.push("/students");
                router.refresh();
            } else onDeleted?.();
            setError(null);
            setConfirming(false);
        });
    }

    if (!confirming) {
        return (
            <>
                <Link className={backToList ? "button" : undefined} href={`/students/${isu}/edit`}>
                    Изменить<LinkPending />
                </Link>
                <button type="button" className="button-danger" onClick={() => {
                    setError(null);
                    setConfirming(true);
                }}>
                    Удалить
                </button>
                <ErrorMessage text={error?.message} />
            </>
        );
    }

    return (
        <span className="confirm">
            {backToList ? "Удалить студента?" : "Удалить?"}
            <button type="button" className="button-danger" disabled={pending} onClick={handleDelete}>
                {pending ? "Удаление…" : "Да"}
            </button>
            <button type="button" disabled={pending} onClick={() => setConfirming(false)}>Нет</button>
        </span>
    );
}
