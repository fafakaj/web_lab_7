import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { audit } from "../audit.js";
import { callBackend } from "../backend.js";
import { CsvWriter } from "../csv.js";
import { publish } from "../events.js";
import { COLUMNS, toCsvValues } from "../studentsCsv.js";
import { createJob, finishJob, reportProgress } from "./jobs.js";

const PAGE_SIZE = 100;
const FILTER_KEYS = ["full_name", "group", "dormitory", "room", "is_foreign", "living", "sort", "order"];
const STUDENT_ACTIONS = new Set(["created", "updated", "deleted"]);

function pickFilters(filters) {
    const picked = {};
    for (const key of FILTER_KEYS) {
        const value = filters?.[key];
        if (typeof value === "string" && value !== "") {
            picked[key] = value;
        }
    }
    return picked;
}

function fileName() {
    return `students-${new Date().toISOString().slice(0, 10)}.csv`;
}

// Страницы из Java по 100 студентов. Генератор ленивый: следующая страница запрашивается,
// только когда предыдущая ушла в WebSocket (backpressure через pipeline).
// Если во время выгрузки студентов добавили или удалили, страницы сдвигаются —
// повторы отбрасываем по ИСУ, а о самих изменениях предупреждаем в итоге задания
async function* students(job, session, filters) {
    const seen = new Set();
    for (let page = 1; ; page++) {
        const query = new URLSearchParams({ ...filters, page, size: PAGE_SIZE });
        const data = await callBackend("GET", `/requests?${query}`, { token: session.token });
        job.progress.total = data.total;
        for (const student of data.items) {
            if (!seen.has(student.isu_id)) {
                seen.add(student.isu_id);
                yield student;
            }
        }
        job.progress.rows = seen.size;
        reportProgress(job);
        if (data.items.length < PAGE_SIZE || page * PAGE_SIZE >= data.total) {
            return;
        }
    }
}

async function run(job, session, filters) {
    const startSeq = audit.lastSeq;
    const writer = new CsvWriter({ header: COLUMNS, toValues: toCsvValues });
    try {
        await session.sendFile({ job_id: job.id, name: fileName(), type: "text/csv" },
            (channel) => pipeline(Readable.from(students(job, session, filters)), writer, channel));

        const changed = audit.countSince(startSeq, (entry) => STUDENT_ACTIONS.has(entry.action));
        const summary = { rows: writer.rows, changed_during_export: changed };
        finishJob(job, "done", { summary });
        await publish([{
            id: job.id,
            at: new Date().toISOString(),
            actor: job.owner,
            action: "export",
            source: "csv",
            summary: { ...summary, filters },
        }]);
    } catch (error) {
        finishJob(job, "failed", { message: error.status === 401 ? "Сессия истекла во время экспорта" : error.message });
    }
}

// export.start { filters } — выгрузить в CSV всех студентов, подходящих под фильтры списка
export function startExport(session, { filters }) {
    const picked = pickFilters(filters);
    const job = createJob("export", session.user.username, { filters: picked });
    run(job, session, picked);
    return { job_id: job.id };
}
