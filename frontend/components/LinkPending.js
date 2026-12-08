"use client";

import { useLinkStatus } from "next/link";

// Ставится внутрь <Link>: пока страница загружается, рядом с ссылкой видно «…»
export default function LinkPending() {
    const { pending } = useLinkStatus();
    return pending ? <span className="link-pending" role="status" aria-label="Загрузка">…</span> : null;
}
