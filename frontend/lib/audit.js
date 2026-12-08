import "server-only";
import { realtimeRequest } from "./api.js";

export const AUDIT_TAG = "audit";

// Журнал хранит Node-сервис. Кеш по тегу audit Node сбрасывает сам при каждой новой записи
export function getAudit(params) {
    const active = Object.entries(params).filter(([, value]) => value !== "" && value !== null && value !== undefined);
    const query = new URLSearchParams(active).toString();
    return realtimeRequest("GET", query ? `/api/audit?${query}` : "/api/audit", { tags: [AUDIT_TAG] });
}
