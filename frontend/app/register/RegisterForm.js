"use client";

import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { register } from "@/actions/auth.js";
import { validateRegister } from "@/lib/student.js";
import ErrorMessage from "@/components/ErrorMessage.js";
import Field from "@/components/Field.js";

export default function RegisterForm() {
    const [form, setForm] = useState({ username: "", email: "", password: "", password2: "" });
    const [errors, setErrors] = useState({});
    const [result, submit, pending] = useActionState(register, null);

    const shown = { ...result?.fields, ...errors };

    function handleChange(event) {
        setForm({ ...form, [event.target.name]: event.target.value });
    }

    function handleSubmit(event) {
        event.preventDefault();
        const found = validateRegister(form);
        setErrors(found);
        if (Object.keys(found).length === 0) {
            startTransition(() => submit({
                username: form.username.trim().toLowerCase(),
                email: form.email.trim(),
                password: form.password,
            }));
        }
    }

    return (
        <>
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
                <Field id="username" label="Логин" error={shown.username}>
                    <input id="username" name="username" value={form.username} onChange={handleChange}
                           required minLength={3} maxLength={32} autoComplete="username" />
                </Field>
                <Field id="email" label="Почта" error={shown.email}>
                    <input id="email" name="email" type="email" value={form.email} onChange={handleChange}
                           required maxLength={254} autoComplete="email" />
                </Field>
                <Field id="password" label="Пароль" error={shown.password}>
                    <input id="password" name="password" type="password" value={form.password}
                           onChange={handleChange} required minLength={8} maxLength={64}
                           autoComplete="new-password" />
                </Field>
                <Field id="password2" label="Пароль ещё раз" error={shown.password2}>
                    <input id="password2" name="password2" type="password" value={form.password2}
                           onChange={handleChange} required autoComplete="new-password" />
                </Field>
                <ErrorMessage text={result?.message} />
                <p>
                    <button type="submit" className="button-primary" disabled={pending}>
                        {pending ? "Регистрация…" : "Зарегистрироваться"}
                    </button>
                </p>
            </form>
            <p>Уже есть учётная запись? <Link href="/login">Войдите</Link></p>
        </>
    );
}
