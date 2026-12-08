import { NextResponse } from "next/server";
import { callBackend } from "./lib/backend.js";
import { ACCESS_COOKIE, REFRESH_COOKIE, clearSession, decodeJwt, writeSession } from "./lib/session.js";

// Обновляем access-токен заранее, чтобы он не истёк посреди рендера страницы
const REFRESH_MARGIN_MS = 30_000;
// Сколько помнить результат refresh: параллельные запросы со старой cookie получат те же токены
const REFRESH_REUSE_MS = 60_000;

const GUEST_ONLY = ["/login", "/register"];
const ADMIN_ONLY = [/^\/students\/new$/, /^\/students\/import$/, /^\/students\/[^/]+\/edit$/, /^\/audit$/];

const refreshes = new Map();

function isProtected(pathname) {
    return pathname === "/" || pathname === "/rag" || pathname.startsWith("/agentcraft/") || pathname.startsWith("/students") || pathname.startsWith("/profile") || pathname.startsWith("/audit");
}

// Backend при refresh выдаёт новый refresh-токен, а повторное использование старого отзывает все токены.
// Поэтому одновременные запросы (prefetch нескольких ссылок, две вкладки) делают один refresh на всех.
function refreshOnce(refreshToken) {
    let pending = refreshes.get(refreshToken);
    if (!pending) {
        pending = callBackend("POST", "/auth/refresh", { body: { refresh_token: refreshToken } });
        refreshes.set(refreshToken, pending);
        setTimeout(() => refreshes.delete(refreshToken), REFRESH_REUSE_MS);
        pending.catch((error) => {
            if (error.status === 0 || error.status >= 500) {
                refreshes.delete(refreshToken);
            }
        });
    }
    return pending;
}

async function resolveSession(request) {
    const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
    const payload = decodeJwt(request.cookies.get(ACCESS_COOKIE)?.value);
    const expiresAt = payload ? payload.exp * 1000 : 0;

    if (!refreshToken || expiresAt - Date.now() > REFRESH_MARGIN_MS) {
        return { payload: expiresAt > Date.now() ? payload : null };
    }

    try {
        const tokens = await refreshOnce(refreshToken);
        return { payload: decodeJwt(tokens.access_token), tokens };
    } catch (error) {
        const backendDown = error.status === 0 || error.status >= 500;
        return { payload: backendDown && expiresAt > Date.now() ? payload : null, expired: !backendDown };
    }
}

function loginUrl(request, expired) {
    const { pathname, search } = request.nextUrl;
    const params = new URLSearchParams();
    if (expired) {
        params.set("expired", "1");
    }
    if (pathname !== "/") {
        params.set("from", pathname + search);
    }
    const query = params.toString();
    return new URL(query ? `/login?${query}` : "/login", request.url);
}

export async function middleware(request) {
    const { pathname } = request.nextUrl;
    const { payload, tokens, expired } = await resolveSession(request);

    // Новые токены нужны и браузеру (response), и серверным компонентам этого же запроса (request)
    if (tokens) {
        writeSession(request.cookies, tokens);
    }
    if (expired) {
        clearSession(request.cookies);
    }

    let response;
    if (!payload && isProtected(pathname)) {
        response = NextResponse.redirect(loginUrl(request, expired));
    } else if (payload && GUEST_ONLY.includes(pathname)) {
        response = NextResponse.redirect(new URL("/students", request.url));
    } else if (payload && payload.role !== "ADMIN" && ADMIN_ONLY.some((route) => route.test(pathname))) {
        response = NextResponse.rewrite(new URL("/forbidden", request.url), {
            status: 403,
            request: { headers: request.headers },
        });
    } else {
        response = NextResponse.next({ request: { headers: request.headers } });
    }

    if (tokens) {
        writeSession(response.cookies, tokens);
    }
    if (expired) {
        clearSession(response.cookies);
    }
    return response;
}

export const config = {
    runtime: "nodejs",
    matcher: ["/((?!_next/static|_next/image|favicon.ico|cat.png).*)"],
};
