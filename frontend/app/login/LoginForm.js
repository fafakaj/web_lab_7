"use client";

import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { login } from "@/actions/auth.js";
import ErrorMessage from "@/components/ErrorMessage.js";
import Field from "@/components/Field.js";

export default function LoginForm({ from }) {
    const [form, setForm] = useState({ username: "", password: "" });
    const [result, submit, pending] = useActionState(login, null);

    function handleChange(event) {
        setForm({ ...form, [event.target.name]: event.target.value });
    }

    function handleSubmit(event) {
        event.preventDefault();
        startTransition(() => submit({ ...form, from }));
    }

    return (
        <>
            <form className="auth-form" onSubmit={handleSubmit}>
                <Field id="username" label="Логин">
                    <input id="username" name="username" value={form.username} onChange={handleChange}
                           required autoComplete="username" />
                </Field>
                <Field id="password" label="Пароль">
                    <input id="password" name="password" type="password" value={form.password}
                           onChange={handleChange} required autoComplete="current-password" />
                </Field>
                <ErrorMessage text={result?.message} />
                <p>
                    <button type="submit" className="button-primary" disabled={pending}>
                        {pending ? "Вход…" : "Войти"}
                    </button>
                </p>
            </form>
            <p>Нет учётной записи? <Link href="/register">Зарегистрируйтесь</Link></p>
        </>
    );
}
