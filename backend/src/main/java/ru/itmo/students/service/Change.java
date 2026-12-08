package ru.itmo.students.service;

import java.util.regex.Pattern;

// Кто и откуда меняет студента. actor берётся из проверенного JWT, source — метка для журнала:
// form — форма frontend, import:<id> — импорт CSV, api — прямой запрос к REST API (Swagger, curl)
public record Change(String actor, String source) {
    public static final Change STARTUP = new Change("system", "startup");

    private static final Pattern SOURCE = Pattern.compile("form|import:[0-9a-f-]{36}");

    public static Change of(String actor, String sourceHeader) {
        boolean known = sourceHeader != null && SOURCE.matcher(sourceHeader).matches();
        return new Change(actor, known ? sourceHeader : "api");
    }
}
