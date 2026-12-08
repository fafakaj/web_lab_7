import { formatDate, getDormitoryName } from "./student.js";

export const AUDIT_ACTIONS = {
    created: "Добавлен",
    updated: "Изменён",
    deleted: "Удалён",
    import: "Импорт CSV",
    export: "Экспорт CSV",
};

export const STUDENT_ACTIONS = ["created", "updated", "deleted"];

const FIELD_NAMES = {
    full_name: "ФИО",
    group: "Группа",
    dormitory: "Общежитие",
    room: "Комната",
    check_in: "Дата заселения",
    check_out: "Дата выселения",
    is_foreign: "Иностранец",
    notes: "Заметки",
};

const MODES = { skip: "пропускать существующих", overwrite: "перезаписывать" };

export function isStudentEntry(entry) {
    return STUDENT_ACTIONS.includes(entry.action);
}

export function isImportSource(source) {
    return typeof source === "string" && source.startsWith("import:");
}

export function sourceName(source) {
    if (isImportSource(source)) {
        return "импорт CSV";
    }
    return { form: "форма", api: "REST API", startup: "запуск backend", csv: "CSV" }[source] ?? source;
}

export function formatDateTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return "";
    }
    return date.toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Moscow" });
}

function formatValue(field, value) {
    if (value === null || value === "") {
        return "—";
    }
    if (field === "dormitory") {
        return getDormitoryName(value);
    }
    if (field === "check_in" || field === "check_out") {
        return formatDate(value);
    }
    if (field === "is_foreign") {
        return value ? "да" : "нет";
    }
    return String(value);
}

export function describeChanges(entry) {
    return (entry.changes ?? []).map(({ field, before, after }) =>
        `${FIELD_NAMES[field] ?? field}: ${formatValue(field, before)} → ${formatValue(field, after)}`);
}

export function importSummary(summary) {
    return `строк ${summary.rows}: добавлено ${summary.created}, обновлено ${summary.updated}, `
        + `без изменений ${summary.unchanged}, конфликтов ${summary.conflicts}, ошибок ${summary.errors}`;
}

// Подробности записи для таблицы журнала
export function describeEntry(entry) {
    if (entry.action === "updated") {
        return describeChanges(entry);
    }
    if (entry.action === "deleted" && entry.snapshot) {
        const { group, dormitory, room } = entry.snapshot;
        return [`Было: группа ${group}, ${getDormitoryName(dormitory)}, комната ${room}`];
    }
    if (entry.action === "import") {
        const { summary } = entry;
        const lines = [`Файл ${summary.file_name}, режим: ${MODES[summary.mode] ?? summary.mode}`, importSummary(summary)];
        if (summary.status === "failed") {
            lines.push(`Остановлен: ${summary.message}`);
        }
        return lines;
    }
    if (entry.action === "export") {
        const filters = Object.entries(entry.summary.filters ?? {}).map(([key, value]) => `${key}=${value}`).join(", ");
        return [`Выгружено студентов: ${entry.summary.rows}` + (filters ? `, фильтры: ${filters}` : ", без фильтров")];
    }
    return [];
}

function studentName(entry) {
    return entry.full_name ? `${entry.full_name} (${entry.isu_id})` : entry.isu_id;
}

// Текст уведомления: «admin2: изменён студент Иванов Иван (412345) — Группа: M3301 → M3302»
export function notificationText(entry) {
    if (entry.action === "import") {
        return `${entry.actor}: импорт CSV ${entry.summary.status === "failed" ? "остановлен" : "завершён"} — ${importSummary(entry.summary)}`;
    }
    const verb = { created: "добавлен", updated: "изменён", deleted: "удалён" }[entry.action];
    const changes = entry.action === "updated" ? describeChanges(entry).join("; ") : "";
    return `${entry.actor}: ${verb} студент ${studentName(entry)}` + (changes ? ` — ${changes}` : "");
}
