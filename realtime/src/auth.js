import { callBackend } from "./backend.js";
import { ApiError, unauthorized } from "./errors.js";

// Ответ /api/auth/me помним недолго: SSR журнала и повторные запросы не нагружают Java
const CACHE_MS = 30_000;
const cache = new Map();
setInterval(() => {
    const now = Date.now();
    for (const [token, entry] of cache) if (entry.until <= now) cache.delete(token);
}, CACHE_MS).unref();

export const ACCESS_COOKIE = "access_token";

// Только читает payload (срок действия). Подпись проверяет Java в authenticate
function tokenExpiresAt(token) {
    try {
        const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
        return payload.exp * 1000;
    } catch {
        return 0;
    }
}

// Секрета JWT у Node нет: авторизация остаётся на Java. Кто владелец токена и какая у него роль,
// спрашиваем у Java (/api/auth/me). Поддельный, истёкший или отозванный токен Java отклонит с 401.
export async function authenticate(token) {
    if (!token) {
        throw unauthorized();
    }
    const expiresAt = tokenExpiresAt(token);
    if (expiresAt <= Date.now()) {
        throw new ApiError(401, "TOKEN_EXPIRED", "Срок действия токена истёк");
    }

    const cached = cache.get(token);
    if (cached && cached.until > Date.now()) {
        return cached.user;
    }

    let me;
    try {
        me = await callBackend("GET", "/auth/me", { token });
    } catch (error) {
        if (error.status === 401) {
            throw unauthorized("Сессия недействительна, войдите заново");
        }
        throw error;
    }
    const user = { username: me.username, role: me.role, expiresAt };
    cache.set(token, { user, until: Date.now() + CACHE_MS });
    return user;
}

export function bearerToken(request) {
    const header = request.headers.authorization ?? "";
    return header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : null;
}

export function cookieToken(request) {
    for (const part of (request.headers.cookie ?? "").split(";")) {
        const [name, ...value] = part.trim().split("=");
        if (name === ACCESS_COOKIE) {
            return decodeURIComponent(value.join("="));
        }
    }
    return null;
}

setInterval(() => {
    const now = Date.now();
    for (const [token, entry] of cache) {
        if (entry.until <= now) {
            cache.delete(token);
        }
    }
}, CACHE_MS).unref();
