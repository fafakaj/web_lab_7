"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { errorMessage } from "@/lib/realtimeErrors.js";
import ErrorMessage from "@/components/ErrorMessage.js";
import { useRealtime } from "@/components/RealtimeProvider.js";
import { MODES, statusName } from "./columns.js";

const MAX_FILE_MB = 5;

function percent(done, total) {
    return total > 0 ? Math.min(100, Math.floor((done / total) * 100)) : 0;
}

function csvField(value) {
    const text = String(value ?? "");
    return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function downloadReport(report) {
    const lines = ["line;isu_id;status;message", ...report.map((row) =>
        [row.line, row.isu_id, statusName(row.status), row.message].map(csvField).join(";"))];
    const blob = new Blob(["﻿" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "import-report.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Импорт — фоновое задание Node-сервиса: файл уходит по WebSocket кусками,
// разбор и запросы к Java идут на сервере. Прогресс приходит событиями job во все вкладки владельца
export default function ImportForm() {
    const realtime = useRealtime();
    const [file, setFile] = useState(null);
    const [mode, setMode] = useState("skip");
    const [jobId, setJobId] = useState(null);
    const [sent, setSent] = useState(0);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState(null);
    const [report, setReport] = useState(null);
    const [started, setStarted] = useState(null);
    const [dismissed, setDismissed] = useState([]);

    const jobs = realtime?.jobs ?? {};
    // До первого события job показываем задание по ответу import.start
    const job = jobId ? jobs[jobId] ?? (started?.id === jobId ? started : null) : null;
    const finished = job?.status === "done" || job?.status === "failed";

    // Вернулись на страницу во время импорта (или открыли вторую вкладку) — показываем текущее задание
    useEffect(() => {
        if (jobId) {
            return;
        }
        const own = Object.values(jobs).filter((item) => item.type === "import").at(-1);
        if (own && !dismissed.includes(own.id)) {
            setJobId(own.id);
        }
    }, [jobs, jobId, dismissed]);

    // Отчёт может быть большим: забираем порциями
    useEffect(() => {
        if (!finished || report || !realtime?.client) {
            return;
        }
        let cancelled = false;
        (async () => {
            const items = [];
            let total = 1;
            while (items.length < total) {
                const page = await realtime.client.request("job.report", { job_id: jobId, offset: items.length });
                items.push(...page.items);
                total = page.total;
                if (page.items.length === 0) {
                    break;
                }
            }
            if (!cancelled) {
                setReport(items);
            }
        })().catch((failure) => !cancelled && setError(errorMessage(failure)));
        return () => {
            cancelled = true;
        };
    }, [finished, jobId, report, realtime?.client]);

    async function handleSubmit(event) {
        event.preventDefault();
        setError(null);
        if (!file) {
            return setError("Выберите файл");
        }
        if (file.size > MAX_FILE_MB * 1024 * 1024) {
            return setError(`Файл больше ${MAX_FILE_MB} МБ`);
        }
        const client = realtime.client;
        try {
            const result = await client.request("import.start", { file_name: file.name, size: file.size, mode });
            realtime.markOwnJob(result.job_id);
            setReport(null);
            setSent(0);
            setStarted({
                id: result.job_id,
                params: { file_name: file.name, size: file.size, mode },
                status: "running",
                progress: { bytes: 0, size: file.size, rows: 0 },
            });
            setJobId(result.job_id);
            setUploading(true);
            await client.sendFile(result.job_id, file, setSent);
        } catch (failure) {
            setError(errorMessage(failure));
        } finally {
            setUploading(false);
        }
    }

    function reset() {
        // Завершённое задание больше не подхватываем как «текущее»
        setDismissed([...dismissed, jobId]);
        setJobId(null);
        setReport(null);
        setFile(null);
        setSent(0);
        setError(null);
    }

    const online = realtime?.status === "online";

    if (!job) {
        return (
            <form onSubmit={handleSubmit} className="import-form">
                <ErrorMessage text={error} />
                <p>
                    <label htmlFor="import-file">Файл CSV (до {MAX_FILE_MB} МБ)</label>
                    <input id="import-file" type="file" accept=".csv,text/csv"
                           onChange={(event) => setFile(event.target.files[0] ?? null)} />
                </p>
                <fieldset>
                    <legend>Если студент с таким ИСУ уже есть и данные отличаются</legend>
                    {Object.entries(MODES).map(([value, label]) => (
                        <label key={value} className="checkbox-label">
                            <input type="radio" name="mode" value={value} checked={mode === value}
                                   onChange={() => setMode(value)} />
                            {" "}{label}
                        </label>
                    ))}
                </fieldset>
                <p>
                    <button type="submit" className="button-primary" disabled={!online || uploading}>
                        {online ? "Импортировать" : "Нет соединения с сервисом…"}
                    </button>
                </p>
            </form>
        );
    }

    const { progress, summary } = job;
    return (
        <div className="import-job">
            <ErrorMessage text={error} />
            <p>Файл <b>{job.params.file_name}</b>, режим: {job.params.mode === "skip" ? "пропускать существующих" : "перезаписывать"}</p>

            {!finished && (
                <>
                    {uploading && (
                        <p>
                            <label>Загрузка файла: {percent(sent, job.params.size)}%</label>
                            <progress max={job.params.size} value={sent} />
                        </p>
                    )}
                    <p>
                        <label>Обработка: {percent(progress.bytes, progress.size)}%, строк: {progress.rows}</label>
                        <progress max={progress.size} value={progress.bytes} />
                    </p>
                    <p className="loader" role="status">Импорт идёт. Можно уйти со страницы — он продолжится на сервере</p>
                </>
            )}

            {finished && (
                <>
                    {job.status === "failed"
                        ? <ErrorMessage text={`Импорт остановлен: ${job.message}. Строки до этого места уже обработаны`} />
                        : <p className="success">Импорт завершён</p>}
                    {summary && (
                        <dl className="details">
                            <dt>Строк со студентами</dt><dd>{summary.rows}</dd>
                            <dt>Добавлено</dt><dd>{summary.created}</dd>
                            <dt>Обновлено</dt><dd>{summary.updated}</dd>
                            <dt>Без изменений</dt><dd>{summary.unchanged}</dd>
                            <dt>Конфликтов</dt><dd>{summary.conflicts}</dd>
                            <dt>Ошибок</dt><dd>{summary.errors}</dd>
                        </dl>
                    )}
                    {report === null && <p className="loader" role="status">Загрузка отчёта…</p>}
                    {report?.length > 0 && (
                        <>
                            <h3>Конфликты и ошибки</h3>
                            <table className="report-table">
                                <thead>
                                    <tr><th>Строка</th><th>ИСУ</th><th>Что</th><th>Причина</th></tr>
                                </thead>
                                <tbody>
                                    {report.map((row) => (
                                        <tr key={`${row.line}-${row.status}`}>
                                            <td data-label="Строка">{row.line}</td>
                                            <td data-label="ИСУ">{row.isu_id || "—"}</td>
                                            <td data-label="Что">{statusName(row.status)}</td>
                                            <td data-label="Причина">{row.message}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {summary && summary.conflicts + summary.errors > report.length && (
                                <p>Показаны первые {report.length} записей отчёта</p>
                            )}
                        </>
                    )}
                    <div className="actions">
                        {report?.length > 0 && <button type="button" onClick={() => downloadReport(report)}>Скачать отчёт CSV</button>}
                        <Link className="button" href="/students">К списку студентов</Link>
                        <button type="button" onClick={reset}>Новый импорт</button>
                    </div>
                </>
            )}
        </div>
    );
}
