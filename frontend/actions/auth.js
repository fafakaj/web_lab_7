"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { callBackend } from "@/lib/backend.js";
import { toFormError } from "@/lib/errors.js";
import { clearSession, REFRESH_COOKIE, writeSession } from "@/lib/session.js";

function safeFrom(from) {
    return typeof from === "string" && from.startsWith("/") && !from.startsWith("//") ? from : "/students";
}

export async function login(previous, form) {
    try {
        const tokens = await callBackend("POST", "/auth/login", {
            body: { username: form.username, password: form.password },
        });
        writeSession(await cookies(), tokens);
    } catch (error) {
        return toFormError(error);
    }
    redirect(safeFrom(form.from));
}

export async function register(previous, form) {
    try {
        await callBackend("POST", "/auth/register", {
            body: { username: form.username, email: form.email, password: form.password },
        });
    } catch (error) {
        return toFormError(error);
    }
    return login(previous, form);
}

export async function logout() {
    const store = await cookies();
    const refreshToken = store.get(REFRESH_COOKIE)?.value;
    clearSession(store);
    if (refreshToken) {
        await callBackend("POST", "/auth/logout", { body: { refresh_token: refreshToken } }).catch(() => null);
    }
    redirect("/login");
}
