import { ApiError } from "./errors.js";

const API_URL = `${process.env.BACKEND_URL ?? "http://localhost:8080"}/api`;
const REALTIME_URL = process.env.REALTIME_URL ?? "http://localhost:4000";
const TIMEOUT_MS = 10_000;

async function readBody(response) {
    if (response.status === 204) {
        return null;
    }

    const data = await response.json().catch(() => null);
    if (response.ok) {
        return data;
    }

    const error = data?.error;
    throw new ApiError(
        response.status,
        error?.code ?? "UNKNOWN",
        error?.message ?? `Ошибка сервера (код ${response.status})`,
        error?.details ?? []
    );
}

// Запрос к сервису. Без next — без кеша; с next: { tags, revalidate } — через Data Cache Next.
async function callService(url, method, { body, token, next, headers: extra } = {}) {
    const headers = { ...extra };
    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
    }
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
        response = await fetch(url, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
            ...(next ? { next } : { cache: "no-store" }),
        });
    } catch {
        throw new ApiError(0, "NETWORK", "Сервер недоступен. Проверьте, что он запущен, и повторите попытку");
    }
    return readBody(response);
}

// Java-backend: студенты, пользователи, авторизация
export function callBackend(method, path, options) {
    return callService(API_URL + path, method, options);
}

// Node-сервис: журнал действий (для SSR страницы /audit и истории в досье)
export function callRealtime(method, path, options) {
    return callService(REALTIME_URL + path, method, options);
}
