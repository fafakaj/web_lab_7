import { audit } from "./audit.js";
import { config } from "./config.js";
import { badRequest } from "./errors.js";
import { broadcastAudit } from "./peers.js";

export const STUDENT_FIELDS = ["full_name", "group", "dormitory", "room", "check_in", "check_out", "is_foreign", "notes"];

const JAVA_ACTIONS = { CREATED: "created", UPDATED: "updated", DELETED: "deleted" };
const REVALIDATE_TIMEOUT_MS = 2_000;

function diff(before, after) {
    return STUDENT_FIELDS
        .filter((field) => (before[field] ?? null) !== (after[field] ?? null))
        .map((field) => ({ field, before: before[field] ?? null, after: after[field] ?? null }));
}

// Событие Java → запись журнала. Доверенный источник: Java создаёт событие в той же транзакции,
// что и изменение, поэтому в журнал попадают только изменения, которые действительно сохранены
export function toEntry(event) {
    const action = JAVA_ACTIONS[event?.action];
    if (!action || typeof event.event_id !== "string" || typeof event.isu_id !== "string") {
        throw badRequest("Событие без event_id, isu_id или с неизвестным action");
    }
    const student = event.after ?? event.before ?? {};
    return {
        id: event.event_id,
        at: event.at,
        actor: event.actor,
        action,
        isu_id: event.isu_id,
        full_name: student.full_name ?? null,
        source: event.source,
        changes: action === "updated" ? diff(event.before ?? {}, event.after ?? {}) : null,
        snapshot: action === "deleted" ? event.before : null,
    };
}

// Data Cache Next хранит список, досье и журнал до 60 секунд. Изменения через импорт или Swagger
// идут мимо Server Actions, поэтому кеш сбрасываем отсюда — по каждому событию из Java
export async function revalidateFrontend(entries) {
    const tags = new Set(["audit"]);
    for (const entry of entries) {
        if (entry.isu_id) {
            tags.add("students");
            tags.add(`student:${entry.isu_id}`);
        }
    }
    try {
        const response = await fetch(`${config.frontendUrl}/internal/revalidate`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Service-Key": config.serviceKey },
            body: JSON.stringify({ tags: [...tags] }),
            signal: AbortSignal.timeout(REVALIDATE_TIMEOUT_MS),
        });
        if (!response.ok) {
            console.warn(`Next не сбросил кеш: ответ ${response.status}`);
        }
    } catch (error) {
        // Не критично: кеш Next всё равно устареет через 60 секунд
        console.warn(`Next недоступен для сброса кеша: ${error.message}`);
    }
}

// Запись в журнал → сброс кеша Next → уведомление ADMIN. Именно в таком порядке:
// получив уведомление и нажав «Обновить», пользователь уже увидит свежие данные
export async function publish(items) {
    const fresh = await audit.append(items);
    if (fresh.length > 0) {
        await revalidateFrontend(fresh);
        broadcastAudit(fresh);
    }
    return fresh;
}

// POST /internal/events от Java. Повторы (тот же event_id) журнал отбрасывает,
// но в ответе подтверждаем все: Java пометит их доставленными и больше не пришлёт
export async function acceptJavaEvents(body) {
    if (!Array.isArray(body)) {
        throw badRequest("Ожидается массив событий");
    }
    const entries = body.map(toEntry);
    const fresh = await publish(entries);
    if (fresh.length > 0) {
        console.log(`События из Java: принято ${fresh.length}, повторов ${entries.length - fresh.length}`);
    }
    return { accepted: entries.map((entry) => entry.id) };
}
