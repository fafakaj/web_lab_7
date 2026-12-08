export const COLUMNS_HINT = "isu_id;full_name;group;dormitory;room;check_in;check_out;is_foreign;notes";

export const MODES = {
    skip: "Пропускать существующих — данные в базе не меняются, отличия попадут в отчёт как конфликты",
    overwrite: "Перезаписывать — данные существующих студентов заменяются данными из файла",
};

const STATUSES = { conflict: "конфликт", error: "ошибка" };

export function statusName(status) {
    return STATUSES[status] ?? status;
}
