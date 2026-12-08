"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { DORMITORIES, PATTERNS, SORT_FIELDS } from "@/lib/student.js";
import { DEFAULT_PARAMS, isReadyToSearch, parseListParams, toQuery, toSearchString } from "@/lib/listParams.js";

const TEXT_FIELDS = ["full_name", "group", "room"];
const DEBOUNCE_MS = 700;

function pickText(params) {
    return Object.fromEntries(TEXT_FIELDS.map((field) => [field, params[field]]));
}

function textKey(params) {
    return TEXT_FIELDS.map((field) => params[field]).join("\n");
}

export default function Filters() {
    const pathname = usePathname();
    const params = parseListParams(useSearchParams());
    const [text, setText] = useState(() => pickText(params));
    const [pending, startTransition] = useTransition();
    const pushedText = useRef(textKey(params));

    function navigate(next) {
        pushedText.current = textKey(next);
        const query = toSearchString(next);
        startTransition(() => history.replaceState(null, "", query ? `${pathname}?${query}` : pathname));
    }

    // URL изменился не из полей ввода (назад, сброс фильтров) — показываем значения из URL
    const urlText = textKey(params);
    useEffect(() => {
        if (urlText !== pushedText.current) {
            pushedText.current = urlText;
            setText(pickText(params));
        }
    }, [urlText]);

    // Текстовые поля попадают в URL после паузы в наборе и только когда значение корректно
    useEffect(() => {
        const query = toQuery({ ...params, ...text });
        if (!isReadyToSearch(query) || textKey(query) === urlText) {
            return;
        }
        const timer = setTimeout(() => navigate({ ...params, ...pickText(query), page: 1 }), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [text]);

    function handleTextChange(event) {
        setText({ ...text, [event.target.name]: event.target.value });
    }

    function handleSelectChange(event) {
        const { name, value } = event.target;
        navigate({ ...params, [name]: name === "size" ? Number(value) : value, page: 1 });
    }

    function handleReset() {
        setText(pickText(DEFAULT_PARAMS));
        navigate(DEFAULT_PARAMS);
    }

    return (
        <form className="filters" onSubmit={(event) => event.preventDefault()} aria-busy={pending}>
            <p>
                <label htmlFor="filter-full_name">Поиск по ФИО</label>
                <input id="filter-full_name" name="full_name" value={text.full_name} onChange={handleTextChange}
                       maxLength={100} pattern={PATTERNS.nameSearch.source} placeholder="Иванов" />
            </p>
            <p>
                <label htmlFor="filter-group">Группа</label>
                <input id="filter-group" name="group" value={text.group} onChange={handleTextChange}
                       maxLength={5} pattern="[A-Za-z][0-9]{4}" placeholder="M3301" />
            </p>
            <p>
                <label htmlFor="filter-dormitory">Общежитие</label>
                <select id="filter-dormitory" name="dormitory" value={params.dormitory} onChange={handleSelectChange}>
                    <option value="">Все</option>
                    {Object.entries(DORMITORIES).map(([code, name]) => (
                        <option key={code} value={code}>{name}</option>
                    ))}
                </select>
            </p>
            <p>
                <label htmlFor="filter-room">Комната</label>
                <input id="filter-room" name="room" value={text.room} onChange={handleTextChange}
                       maxLength={4} pattern={PATTERNS.room.source} inputMode="numeric" placeholder="1205" />
            </p>
            <p>
                <label htmlFor="filter-is_foreign">Иностранец</label>
                <select id="filter-is_foreign" name="is_foreign" value={params.is_foreign} onChange={handleSelectChange}>
                    <option value="">Все</option>
                    <option value="true">Да</option>
                    <option value="false">Нет</option>
                </select>
            </p>
            <p>
                <label htmlFor="filter-living">Проживает сейчас</label>
                <select id="filter-living" name="living" value={params.living} onChange={handleSelectChange}>
                    <option value="">Все</option>
                    <option value="true">Да</option>
                    <option value="false">Нет</option>
                </select>
            </p>
            <p>
                <label htmlFor="filter-sort">Сортировать по</label>
                <select id="filter-sort" name="sort" value={params.sort} onChange={handleSelectChange}>
                    {Object.entries(SORT_FIELDS).map(([field, name]) => (
                        <option key={field} value={field}>{name}</option>
                    ))}
                </select>
            </p>
            <p>
                <label htmlFor="filter-order">Порядок</label>
                <select id="filter-order" name="order" value={params.order} onChange={handleSelectChange}>
                    <option value="asc">По возрастанию</option>
                    <option value="desc">По убыванию</option>
                </select>
            </p>
            <p>
                <label htmlFor="filter-size">Студентов на странице</label>
                <select id="filter-size" name="size" value={params.size} onChange={handleSelectChange}>
                    {[5, 10, 20, 50].map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
            </p>
            <p className="filters-actions">
                <button type="button" onClick={handleReset}>Сбросить фильтры</button>
            </p>
        </form>
    );
}
