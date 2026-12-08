"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";

export default function ErrorPage({ reset }) {
    const router = useRouter();

    // refresh заново запрашивает серверные компоненты, reset сбрасывает границу ошибки
    function retry() {
        startTransition(() => {
            router.refresh();
            reset();
        });
    }

    return (
        <>
            <h2>Ошибка</h2>
            <p className="form-error" role="alert">
                Не удалось загрузить данные. Возможно, сервер недоступен — повторите попытку позже
            </p>
            <p><button type="button" className="button-primary" onClick={retry}>Повторить</button></p>
        </>
    );
}
