"use client";

import { useRealtime } from "./RealtimeProvider.js";

const LABELS = {
    online: "онлайн",
    connecting: "подключение…",
    reconnecting: "переподключение…",
    offline: "нет связи",
};

// Состояние WebSocket-соединения с Node-сервисом и задержка по каналу ping
export default function ConnectionStatus() {
    const realtime = useRealtime();
    if (!realtime?.user) {
        return null;
    }
    const { status, rtt } = realtime;
    const title = status === "online" && rtt !== null ? `WebSocket, задержка ${rtt} мс` : "WebSocket";

    return (
        <span className={`connection connection-${status}`} title={title} role="status">
            <span className="connection-dot" aria-hidden="true" />
            {LABELS[status]}
        </span>
    );
}
