import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { callBackend, callRealtime } from "./backend.js";
import { ACCESS_COOKIE, userFromToken } from "./session.js";

const REVALIDATE_SECONDS = 60;

export async function getCurrentUser() {
    return userFromToken((await cookies()).get(ACCESS_COOKIE)?.value);
}

async function asUser(call, method, path, { body, tags, headers } = {}) {
    const token = (await cookies()).get(ACCESS_COOKIE)?.value;
    const next = tags ? { tags, revalidate: REVALIDATE_SECONDS } : undefined;

    try {
        return await call(method, path, { body, token, next, headers });
    } catch (error) {
        if (error.status === 401) {
            redirect("/session-expired");
        }
        throw error;
    }
}

// Запрос от имени пользователя: access-токен из httpOnly-cookie уходит в заголовке Authorization.
// Заголовок входит в ключ Data Cache, поэтому кеш у каждого токена свой.
export function apiRequest(method, path, options) {
    return asUser(callBackend, method, path, options);
}

// То же к Node-сервису. Кто пользователь и какая у него роль, Node спрашивает у Java по этому же токену
export function realtimeRequest(method, path, options) {
    return asUser(callRealtime, method, path, options);
}
