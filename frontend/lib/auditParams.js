export const AUDIT_DEFAULTS = {
    isu_id: "",
    action: "",
    actor: "",
    page: 1,
    size: 20,
};

function toPositiveInt(value, fallback) {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : fallback;
}

// Фильтры журнала живут в URL, как у списка студентов: /audit?action=deleted&page=2
export function parseAuditParams(search) {
    const params = {};
    for (const [key, fallback] of Object.entries(AUDIT_DEFAULTS)) {
        params[key] = (typeof search.get === "function" ? search.get(key) : [search[key]].flat()[0]) ?? fallback;
    }
    params.page = toPositiveInt(params.page, AUDIT_DEFAULTS.page);
    params.size = toPositiveInt(params.size, AUDIT_DEFAULTS.size);
    return params;
}

export function auditHref(params) {
    const changed = Object.entries(params).filter(([key, value]) => value !== "" && String(value) !== String(AUDIT_DEFAULTS[key]));
    const query = new URLSearchParams(changed).toString();
    return query ? `/audit?${query}` : "/audit";
}

// Подходит ли запись под фильтры страницы — для записей, пришедших вживую
export function matchesAudit(entry, params) {
    return (!params.isu_id || entry.isu_id === params.isu_id)
        && (!params.action || entry.action === params.action)
        && (!params.actor || entry.actor === params.actor);
}
