import { randomUUID } from "node:crypto";
import { forbidden, notFound } from "../errors.js";
import { sendToUser } from "../peers.js";

const KEEP_JOBS = 50;
const PROGRESS_INTERVAL_MS = 250;
const REPORT_PAGE = 200;

// Фоновые задания импорта и экспорта. Состояния: running → done | failed.
// Живут в памяти сервиса; итог каждого задания пишется в журнал, поэтому не теряется при перезапуске
const jobs = new Map();

export function createJob(type, owner, params) {
    const job = {
        id: randomUUID(),
        type,
        owner,
        params,
        status: "running",
        phase: type === "import" ? "upload" : "export",
        progress: { bytes: 0, size: params.size ?? 0, rows: 0, total: null },
        summary: null,
        message: null,
        report: [],
        created_at: new Date().toISOString(),
        finished_at: null,
        lastSent: 0,
    };
    jobs.set(job.id, job);

    if (jobs.size > KEEP_JOBS) {
        const oldest = [...jobs.values()].find((item) => item.status !== "running");
        if (oldest) {
            jobs.delete(oldest.id);
        }
    }
    return job;
}

export function publicJob(job) {
    return {
        id: job.id,
        type: job.type,
        owner: job.owner,
        params: job.params,
        status: job.status,
        phase: job.phase,
        progress: job.progress,
        summary: job.summary,
        message: job.message,
        report_size: job.report.length,
        created_at: job.created_at,
        finished_at: job.finished_at,
    };
}

// Прогресс уходит во все вкладки владельца не чаще 4 раз в секунду: сотни строк импорта
// не превращаются в сотни сообщений
export function reportProgress(job, force = false) {
    const now = Date.now();
    if (force || now - job.lastSent >= PROGRESS_INTERVAL_MS) {
        job.lastSent = now;
        sendToUser(job.owner, "job", publicJob(job));
    }
}

export function finishJob(job, status, { summary = null, message = null } = {}) {
    job.status = status;
    job.phase = "finished";
    job.summary = summary;
    job.message = message;
    job.finished_at = new Date().toISOString();
    reportProgress(job, true);
}

export function jobsOf(username) {
    return [...jobs.values()].filter((job) => job.owner === username).map(publicJob);
}

function ownJob(session, id) {
    const job = jobs.get(id);
    if (!job) {
        throw notFound("Задание не найдено: возможно, сервис перезапускался");
    }
    if (job.owner !== session.user.username && session.user.role !== "ADMIN") {
        throw forbidden();
    }
    return job;
}

export function getJob(session, { job_id }) {
    return publicJob(ownJob(session, job_id));
}

// Отчёт может быть большим — отдаём порциями, чтобы клиент получал его небольшими сообщениями WebSocket
export function getReport(session, { job_id, offset = 0 }) {
    const job = ownJob(session, job_id);
    const start = Number.isInteger(offset) && offset > 0 ? offset : 0;
    return { items: job.report.slice(start, start + REPORT_PAGE), total: job.report.length };
}
