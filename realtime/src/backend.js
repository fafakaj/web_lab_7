import { config } from "./config.js";
import { ApiError } from "./errors.js";

const API_URL = `${config.backendUrl}/api`;
const TIMEOUT_MS = 10_000;

// Запрос к Java-backend от имени пользователя (его access-токен). Права проверяет Java.
// source — метка для журнала (заголовок X-Change-Source), например import:<id>
export async function callBackend(method, path, { token, body, source } = {}) {
    const headers = {};
    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
    }
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }
    if (source) {
        headers["X-Change-Source"] = source;
    }

    let response;
    try {
        response = await fetch(API_URL + path, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    } catch {
        throw new ApiError(0, "NETWORK", "Java-backend недоступен");
    }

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
        error?.message ?? `Ошибка Java-backend (код ${response.status})`,
        error?.details ?? []
    );
}

export function studentPath(isu) {
    return `/requests/${encodeURIComponent(isu)}`;
}
