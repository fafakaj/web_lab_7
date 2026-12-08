export const ACCESS_COOKIE = "access_token";
export const REFRESH_COOKIE = "refresh_token";

const COOKIE_OPTIONS = { httpOnly: true, sameSite: "lax", path: "/" };

// Только читает payload. Подпись проверяет Java-backend при каждом запросе.
export function decodeJwt(token) {
    try {
        const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        const json = new TextDecoder().decode(Uint8Array.from(atob(payload), (char) => char.charCodeAt(0)));
        return JSON.parse(json);
    } catch {
        return null;
    }
}

export function userFromToken(token) {
    const payload = decodeJwt(token);
    if (!payload || payload.exp * 1000 <= Date.now()) {
        return null;
    }
    return { username: payload.sub, role: payload.role };
}

// store — cookies() из next/headers или request.cookies / response.cookies в middleware
export function writeSession(store, tokens) {
    store.set(ACCESS_COOKIE, tokens.access_token, { ...COOKIE_OPTIONS, maxAge: tokens.expires_in });
    store.set(REFRESH_COOKIE, tokens.refresh_token, {
        ...COOKIE_OPTIONS,
        expires: new Date(decodeJwt(tokens.refresh_token).exp * 1000),
    });
}

export function clearSession(store) {
    store.delete(ACCESS_COOKIE);
    store.delete(REFRESH_COOKIE);
}
