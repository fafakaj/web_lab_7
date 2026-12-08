import { normalizeName, PATTERNS } from "./student.js";

export const DEFAULT_PARAMS = {
    full_name: "",
    group: "",
    dormitory: "",
    room: "",
    is_foreign: "",
    living: "",
    sort: "full_name",
    order: "asc",
    page: 1,
    size: 10,
};

function toPositiveInt(value, fallback) {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : fallback;
}

// Параметры списка живут в URL: /students?group=M3301&page=2. Незнакомые ключи отбрасываются.
export function parseListParams(search) {
    const get = (key) => (typeof search.get === "function" ? search.get(key) : [search[key]].flat()[0]);
    const params = {};
    for (const [key, fallback] of Object.entries(DEFAULT_PARAMS)) {
        params[key] = get(key) ?? fallback;
    }
    params.page = toPositiveInt(params.page, DEFAULT_PARAMS.page);
    params.size = toPositiveInt(params.size, DEFAULT_PARAMS.size);
    return params;
}

export function toSearchString(params) {
    const changed = Object.entries(params).filter(([key, value]) => value !== "" && String(value) !== String(DEFAULT_PARAMS[key]));
    return new URLSearchParams(changed).toString();
}

export function listHref(params) {
    const query = toSearchString(params);
    return query ? `/students?${query}` : "/students";
}

export function toQuery(params) {
    return { ...params, full_name: normalizeName(params.full_name), group: params.group.trim().toUpperCase() };
}

export function isReadyToSearch(query) {
    return (query.full_name === "" || PATTERNS.nameSearch.test(query.full_name))
        && (query.group === "" || PATTERNS.group.test(query.group))
        && (query.room === "" || PATTERNS.room.test(query.room));
}
