"use client";

import {useSearchParams} from "next/navigation";
import {auditHref, parseAuditParams} from "@/lib/auditParams";
import Link from "next/link";
import { AUDIT_ACTIONS } from "@/lib/auditFormat.js";

export default function AuditFilters() {
    const params = parseAuditParams(useSearchParams());
    return (
        <form action="/audit" onSubmit={event => {
            event.preventDefault();
            history.pushState(null, "", auditHref({...params, ...Object.fromEntries(new FormData(event.currentTarget)), page:1}));
        }} className="filters" key={JSON.stringify(params)}>
            <p>
                <label htmlFor="audit-isu_id">ИСУ</label>
                <input id="audit-isu_id" name="isu_id" defaultValue={params.isu_id} maxLength={6}
                       pattern="[0-9]{6}" inputMode="numeric" placeholder="412345" />
            </p>
            <p>
                <label htmlFor="audit-action">Действие</label>
                <select id="audit-action" name="action" defaultValue={params.action}>
                    <option value="">Все</option>
                    {Object.entries(AUDIT_ACTIONS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </select>
            </p>
            <p>
                <label htmlFor="audit-actor">Пользователь</label>
                <input id="audit-actor" name="actor" defaultValue={params.actor} maxLength={32}
                       pattern="[a-z0-9_]+" placeholder="admin" />
            </p>
            <p className="filters-actions">
                <button type="submit" className="button-primary">Найти</button>
                {" "}
                <Link className="button" href="/audit" prefetch={false} onNavigate={event => {event.preventDefault(); history.pushState(null, "", "/audit");}}>Сбросить</Link>
            </p>
        </form>
    );
}
