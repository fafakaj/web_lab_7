import { Suspense } from "react";
import { auditHref, parseAuditParams } from "@/lib/auditParams.js";
import AuditFilters from "@/components/AuditFilters.js";
import Loader from "@/components/Loader.js";
import AuditList from "./AuditList.js";

export const metadata = { title: "Журнал действий" };

// Как список студентов: фильтры сразу, таблица потоком. Записи хранит Node-сервис,
// первая порция приходит через SSR, новые — вживую по WebSocket
export default async function AuditPage({ searchParams }) {
    const params = parseAuditParams(await searchParams);

    return (
        <>
            <h2>Журнал действий со студентами</h2>
            <AuditFilters />
            <Suspense key={auditHref(params)} fallback={<Loader />}>
                <AuditList params={params} />
            </Suspense>
        </>
    );
}
