"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { listHref, parseListParams } from "@/lib/listParams";
import { auditHref, parseAuditParams } from "@/lib/auditParams";
import { useRealtime } from "./RealtimeProvider";
import AuditTable from "./AuditTable";
import StudentTable from "./StudentTable";
import Pagination from "./Pagination";
import Loader from "./Loader";
import ErrorMessage from "./ErrorMessage";
import StaleBanner from "./StaleBanner";

export default function LiveList({ kind, initial, initialHref, isAdmin }) {
    const search = useSearchParams();
    const students = kind === "students";
    const params = students ? parseListParams(search) : parseAuditParams(search);
    const href = students ? listHref : auditHref;
    const key = href(params);
    const { client, status } = useRealtime();
    const [page, setPage] = useState({key: initialHref, ...initial});
    const [revision, setRevision] = useState(0);
    const seen = useRef({key: initialHref, revision: 0, session: null});
    useEffect(() => {
        setPage({key: initialHref, ...initial});
        seen.current = {key: initialHref, revision: 0, session: null};
    }, [initialHref, initial]);
    useEffect(() => {
        if (status !== "online") return;
        const session = client.sessionId;
        if (seen.current.key === key && seen.current.revision === revision &&
            (!seen.current.session || seen.current.session === session)) {
            seen.current.session = session;
            return;
        }
        let current = true;
        const values = Object.fromEntries(new URL(key, location.href).searchParams);
        client.request(kind + ".list", values).then(data => {
            if (!current) return;
            if (students && !data.items.length && data.page > 1) {
                history.replaceState(null, "", listHref({...values, page: Math.max(1, Math.ceil(data.total/data.size))}));
                return;
            }
            seen.current = {key, revision, session};
            setPage({key, data});
        }).catch(error => {
            if (!current) return;
            seen.current = {key, revision, session};
            setPage({key, error:[error.message, ...(error.details || []).map(x => x.message)].join(". ")});
        });
        return () => { current = false; };
    }, [client, status, kind, key, revision, students]);
    const refresh = () => setRevision(value => value + 1);
    if (page.key !== key) return status === "online" ? <Loader /> : <p role="status">Ожидаю соединения…</p>;
    if (page.error) return <><ErrorMessage text={page.error} /><button onClick={refresh}>Повторить</button></>;
    const data = page.data;
    return <>
        {students ? <>
            <StaleBanner onRefresh={refresh} />
            <StudentTable students={data.items} isAdmin={isAdmin} onDeleted={refresh} />
        </> : <AuditTable initial={data.items} params={params} live={params.page === 1} />}
        <Pagination params={params} page={data.page} size={data.size} total={data.total}
                    href={href} label={students ? "всего студентов" : "всего записей"} />
    </>;
}
