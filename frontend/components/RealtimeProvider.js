"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { isImportSource, isStudentEntry, notificationText } from "@/lib/auditFormat.js";
import { RealtimeClient } from "@/lib/realtime.js";

const RealtimeContext = createContext(null);

const TOAST_MS = 6_000;
const KEEP_NOTIFICATIONS = 20;
// Своё изменение узнаём по ИСУ, если событие пришло в течение этого времени после сохранения
const OWN_CHANGE_MS = 30_000;
// Пропущено больше — вместо пачки всплывашек одна сводная
const MAX_REPLAY_TOASTS = 3;

let nextToastId = 1;

// Одно WebSocket-соединение на вкладку. Живёт в корневом layout, поэтому не рвётся при переходах
// между страницами. Подключается только вошедший пользователь; при выходе соединение закрывается
export default function RealtimeProvider({ user, children }) {
    const [client, setClient] = useState(null);
    const [status, setStatus] = useState("offline");
    const [rtt, setRtt] = useState(null);
    const [toasts, setToasts] = useState([]);
    const [notifications, setNotifications] = useState([]);
    const [unread, setUnread] = useState(0);
    const [jobs, setJobs] = useState({});
    const ownChanges = useRef(new Map());
    const ownJobs = useRef(new Set());
    const auditListeners = useRef(new Set());

    const username = user?.username;
    const isAdmin = user?.role === "ADMIN";

    // Сохранение из этой вкладки: событие о нём не показываем всплывашкой и плашкой.
    // Во второй вкладке того же пользователя метки нет — там уведомление появится
    const markOwnChange = useCallback((isu) => {
        ownChanges.current.set(isu, Date.now());
    }, []);

    const markOwnJob = useCallback((jobId) => {
        ownJobs.current.add(jobId);
    }, []);

    const isOwn = useCallback((entry) => {
        if (entry.actor !== username) {
            return false;
        }
        if (isImportSource(entry.source)) {
            return ownJobs.current.has(entry.source.slice("import:".length));
        }
        if (entry.action === "import" || entry.action === "export") {
            return ownJobs.current.has(entry.id);
        }
        const markedAt = ownChanges.current.get(entry.isu_id);
        return markedAt !== undefined && Date.now() - markedAt < OWN_CHANGE_MS;
    }, [username]);

    // Подписка страниц на записи журнала (плашки «Данные изменились», живой журнал)
    const subscribeAudit = useCallback((callback) => {
        auditListeners.current.add(callback);
        return () => auditListeners.current.delete(callback);
    }, []);

    const dismissToast = useCallback((id) => {
        setToasts((current) => current.filter((toast) => toast.id !== id));
    }, []);

    const notify = useCallback((items) => {
        const created = items.map((item) => ({ id: nextToastId++, at: Date.now(), ...item }));
        setToasts((current) => [...current, ...created].slice(-5));
        setNotifications((current) => [...created.reverse(), ...current].slice(0, KEEP_NOTIFICATIONS));
        setUnread((count) => count + created.length);
        for (const toast of created) {
            setTimeout(() => dismissToast(toast.id), TOAST_MS);
        }
    }, [dismissToast]);

    const markRead = useCallback(() => setUnread(0), []);

    useEffect(() => {
        if (!username) {
            return;
        }
        const realtime = new RealtimeClient();
        setClient(realtime);

        const unsubscribe = [
            realtime.on("status", setStatus),
            realtime.on("rtt", setRtt),
            realtime.on("hello", ({ jobs: list }) => {
                setJobs(Object.fromEntries(list.map((job) => [job.id, job])));
            }),
            realtime.on("job", (job) => setJobs((current) => ({ ...current, [job.id]: job }))),
            realtime.on("audit", ({ entries, replayed }) => {
                const foreign = entries.filter((entry) => !isOwn(entry));
                auditListeners.current.forEach((callback) => callback(entries, foreign));

                // Строки импорта не показываем по одной: за импорт будет одна сводная запись
                const shown = foreign.filter((entry) =>
                    (isStudentEntry(entry) && !isImportSource(entry.source)) || entry.action === "import");
                if (replayed && shown.length > MAX_REPLAY_TOASTS) {
                    notify([{ text: `Пока не было связи, произошло изменений: ${shown.length}. Подробности — в журнале`, href: "/audit" }]);
                } else if (shown.length > 0) {
                    notify(shown.map((entry) => ({
                        text: notificationText(entry),
                        href: entry.action === "import" ? "/audit?action=import"
                            : entry.action === "deleted" ? `/audit?isu_id=${entry.isu_id}` : `/students/${entry.isu_id}`,
                    })));
                }
            }),
        ];
        realtime.start();

        return () => {
            unsubscribe.forEach((off) => off());
            realtime.stop();
            setClient(null);
            setStatus("offline");
            setJobs({});
        };
    }, [username, isOwn, notify]);

    const value = useMemo(() => ({
        client, status, rtt, user, isAdmin, toasts, notifications, unread, jobs,
        markOwnChange, markOwnJob, isOwn, subscribeAudit, dismissToast, markRead,
    }), [client, status, rtt, user, isAdmin, toasts, notifications, unread, jobs,
        markOwnChange, markOwnJob, isOwn, subscribeAudit, dismissToast, markRead]);

    return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime() {
    return useContext(RealtimeContext);
}

// callback(entries, foreign) на каждую пачку записей журнала; foreign — без своих изменений этой вкладки
export function useAuditEntries(callback) {
    const realtime = useRealtime();
    const saved = useRef(callback);
    saved.current = callback;
    const subscribe = realtime?.subscribeAudit;
    useEffect(() => subscribe?.((entries, foreign) => saved.current(entries, foreign)), [subscribe]);
}
