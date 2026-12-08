"use client";

import { useState } from "react";
import Link from "next/link";
import { useRealtime } from "./RealtimeProvider.js";

function formatTime(at) {
    return new Date(at).toLocaleTimeString("ru-RU", { timeStyle: "short" });
}

// Колокольчик с непрочитанными (только ADMIN получает события) и всплывашки в углу экрана.
// Уведомления хранятся только в этой вкладке — вся история есть в журнале
export default function Notifications() {
    const realtime = useRealtime();
    const [open, setOpen] = useState(false);
    if (!realtime?.isAdmin) {
        return null;
    }
    const { toasts, notifications, unread, dismissToast, markRead } = realtime;

    function toggle() {
        setOpen(!open);
        markRead();
    }

    return (
        <>
            <span className="notifications">
                <button type="button" className="bell" onClick={toggle} aria-expanded={open}
                        aria-label={`Уведомления, непрочитанных: ${unread}`}>
                    Уведомления{unread > 0 && <span className="badge">{unread}</span>}
                </button>
                {open && (
                    <div className="notifications-panel">
                        {notifications.length === 0 ? (
                            <p>Пока ничего не происходило</p>
                        ) : (
                            <ul>
                                {notifications.map((item) => (
                                    <li key={item.id}>
                                        <time>{formatTime(item.at)}</time>{" "}
                                        <Link href={item.href} onClick={() => setOpen(false)}>{item.text}</Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <p><Link href="/audit" onClick={() => setOpen(false)}>Весь журнал →</Link></p>
                    </div>
                )}
            </span>
            <div className="toasts" aria-live="polite">
                {toasts.map((toast) => (
                    <div key={toast.id} className="toast">
                        <Link href={toast.href} onClick={() => dismissToast(toast.id)}>{toast.text}</Link>
                        <button type="button" className="toast-close" onClick={() => dismissToast(toast.id)}
                                aria-label="Закрыть">×</button>
                    </div>
                ))}
            </div>
        </>
    );
}
