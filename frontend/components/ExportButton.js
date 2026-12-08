"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { errorMessage } from "@/lib/realtimeErrors.js";
import { parseListParams } from "@/lib/listParams.js";
import ErrorMessage from "./ErrorMessage.js";
import { useRealtime } from "./RealtimeProvider.js";

function download(name, blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Экспорт того, что сейчас отфильтровано в списке (все страницы). Файл приходит по каналу file
export default function ExportButton() {
    const realtime = useRealtime();
    const { page, size, ...filters } = parseListParams(useSearchParams());
    const [jobId, setJobId] = useState(null);
    const [error, setError] = useState(null);
    const [notice, setNotice] = useState(null);

    const client = realtime?.client;
    const job = jobId ? realtime?.jobs[jobId] : null;
    const running = Boolean(jobId) && job?.status !== "done" && job?.status !== "failed";

    // События передачи и ответ export.start приходят независимо. Связываем их по job_id.
    const [files, setFiles] = useState({});
    useEffect(() => client?.on("file", (file) => setFiles((current) => ({ ...current, [file.job_id]: file }))), [client]);

    const file = jobId ? files[jobId] : null;
    useEffect(() => {
        if (!file) {
            return;
        }
        if (file.error) {
            setError(file.error);
        } else {
            download(file.name, file.blob);
        }
        setFiles((current) => {
            const { [file.job_id]: done, ...rest } = current;
            return rest;
        });
    }, [file]);

    useEffect(() => {
        if (job?.status === "failed") {
            setError(job.message);
        } else if (job?.status === "done") {
            const changed = job.summary.changed_during_export;
            setNotice(`Выгружено студентов: ${job.summary.rows}.` + (changed > 0
                ? ` Пока шла выгрузка, данные менялись (изменений: ${changed}) — файл может не совпадать с текущим списком`
                : ""));
        }
    }, [job?.status]);

    async function start() {
        setError(null);
        setNotice(null);
        try {
            const result = await client.request("export.start", { filters });
            realtime.markOwnJob(result.job_id);
            setJobId(result.job_id);
        } catch (failure) {
            setError(errorMessage(failure));
        }
    }

    const online = realtime?.status === "online";
    const progress = job?.progress.total ? ` ${job.progress.rows} из ${job.progress.total}` : "";

    return (
        <>
            <button type="button" onClick={start} disabled={!online || running}
                    title={online ? "Скачать CSV со всеми студентами под текущими фильтрами" : "Нет соединения с сервисом"}>
                {running ? `Экспорт…${progress}` : "Экспорт CSV"}
            </button>
            {notice && <span className="export-notice">{notice}</span>}
            <ErrorMessage text={error} />
        </>
    );
}
