import { unescapeFormula } from "./csv.js";

// Колонки как в JSON API. check_out и notes в файле необязательны
export const COLUMNS = ["isu_id", "full_name", "group", "dormitory", "room", "check_in", "check_out", "is_foreign", "notes"];
const REQUIRED = COLUMNS.filter((column) => column !== "check_out" && column !== "notes");

const TRUE = new Set(["true", "1", "да", "yes"]);
const FALSE = new Set(["false", "0", "нет", "no"]);

export function toCsvValues(student) {
    return [
        student.isu_id,
        student.full_name,
        student.group,
        student.dormitory,
        student.room,
        student.check_in,
        student.check_out ?? "",
        student.is_foreign ? "true" : "false",
        student.notes ?? "",
    ];
}

// Заголовок → номера колонок. Ошибка в заголовке останавливает импорт целиком:
// без него ни одну строку нельзя разобрать
export function parseHeader(fields) {
    const names = fields.map((name) => name.trim().toLowerCase());
    const unknown = names.filter((name) => !COLUMNS.includes(name));
    if (unknown.length > 0) {
        throw new Error(`Неизвестные колонки: ${unknown.join(", ")}. Допустимые: ${COLUMNS.join(", ")}`);
    }
    const duplicate = names.find((name, i) => names.indexOf(name) !== i);
    if (duplicate) {
        throw new Error(`Колонка ${duplicate} повторяется`);
    }
    const missing = REQUIRED.filter((column) => !names.includes(column));
    if (missing.length > 0) {
        throw new Error(`Нет обязательных колонок: ${missing.join(", ")}`);
    }
    return names;
}

// Excel может сохранить дату как 01.09.2024 — принимаем и такой формат
function toIsoDate(text) {
    const ru = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
    return ru ? `${ru[3]}-${ru[2]}-${ru[1]}` : text;
}

// Строка CSV → тело запроса к Java. Здесь только разбор формата (типы, пустые значения):
// правила предметной области (шаблоны ИСУ и группы, даты проживания) проверяет Java
export function toStudentRequest(header, record) {
    if (record.tooLong) {
        return { error: "Слишком длинное значение в одной из колонок" };
    }
    if (record.fields.length !== header.length) {
        return { error: `Ожидалось колонок: ${header.length}, в строке: ${record.fields.length}` };
    }
    const value = {};
    header.forEach((name, i) => {
        value[name] = unescapeFormula(record.fields[i].trim());
    });

    const foreign = value.is_foreign.toLowerCase();
    if (!TRUE.has(foreign) && !FALSE.has(foreign)) {
        return { error: "is_foreign — true или false" };
    }
    return {
        student: {
            isu_id: value.isu_id,
            full_name: value.full_name,
            group: value.group,
            dormitory: value.dormitory.toLowerCase(),
            room: value.room,
            check_in: toIsoDate(value.check_in),
            check_out: value.check_out ? toIsoDate(value.check_out) : null,
            is_foreign: TRUE.has(foreign),
            notes: value.notes ?? "",
        },
    };
}

// Совпадает ли строка файла с тем, что уже в базе. Пробелы и регистр группы Java всё равно
// нормализует, поэтому «Иванов  Иван» и «Иванов Иван» — не конфликт
export function sameStudent(a, b) {
    const normalize = (student) => [
        student.full_name.trim().replace(/\s+/g, " "),
        student.group.trim().toUpperCase(),
        student.dormitory,
        student.room,
        student.check_in,
        student.check_out ?? null,
        Boolean(student.is_foreign),
        (student.notes ?? "").trim(),
    ];
    return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}

export function changedFields(current, incoming) {
    return COLUMNS.filter((column) => column !== "isu_id"
        && !sameStudent({ ...current, [column]: current[column] }, { ...current, [column]: incoming[column] }));
}
