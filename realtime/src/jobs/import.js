import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { callBackend, studentPath } from "../backend.js";
import { CsvError, CsvParser } from "../csv.js";
import { badRequest, conflict } from "../errors.js";
import { publish } from "../events.js";
import { changedFields, parseHeader, sameStudent, toStudentRequest } from "../studentsCsv.js";
import { createJob, finishJob, reportProgress } from "./jobs.js";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_REPORT_ROWS = 5_000;
const UPLOAD_START_TIMEOUT_MS = 30_000;
// Столько сетевых ошибок подряд — Java недоступна, дальше строки не обрабатываем
const MAX_NETWORK_ERRORS = 3;
export const MODES = ["skip", "overwrite"];

const FIELD_NAMES = {
    full_name: "ФИО",
    group: "группа",
    dormitory: "общежитие",
    room: "комната",
    check_in: "дата заселения",
    check_out: "дата выселения",
    is_foreign: "иностранец",
    notes: "заметки",
};

// Импорт меняет данные, поэтому одновременно идёт только один: два файла с одним ИСУ
// не перезапишут друг друга вперемешку
let running = null;

class FatalImportError extends Error {
}

function errorText(error) {
    const details = error.details?.map((detail) => detail.message) ?? [];
    return details.length > 0 ? details.join("; ") : error.message;
}

async function findStudent(token, isu) {
    try {
        return await callBackend("GET", studentPath(isu), { token });
    } catch (error) {
        if (error.status === 404) {
            return null;
        }
        throw error;
    }
}

function createImporter(job, session, parser) {
    const { mode } = job.params;
    const source = `import:${job.id}`;
    const counts = { rows: 0, created: 0, updated: 0, unchanged: 0, conflicts: 0, errors: 0 };
    const seen = new Map();
    let header = null;
    let networkErrors = 0;

    function note(status, line, isu, message) {
        counts[status === "conflict" ? "conflicts" : "errors"]++;
        if (job.report.length < MAX_REPORT_ROWS) {
            job.report.push({ line, isu_id: isu ?? "", status, message });
        }
    }

    // Строка файла → запрос к Java. Каждая строка — отдельное изменение со своей проверкой
    // и своим событием в журнале; ошибка одной строки не отменяет остальные (частичный импорт)
    async function apply(line, student) {
        const token = session.token;
        let current = await findStudent(token, student.isu_id);

        if (!current) {
            try {
                await callBackend("POST", "/requests", { token, body: student, source });
                counts.created++;
                return;
            } catch (error) {
                // Студента добавили, пока шёл импорт: дальше как с существующим
                if (error.status !== 409) {
                    throw error;
                }
                current = await findStudent(token, student.isu_id);
                if (!current) {
                    throw error;
                }
            }
        }

        if (sameStudent(current, student)) {
            counts.unchanged++;
            return;
        }
        const fields = changedFields(current, student).map((field) => FIELD_NAMES[field]).join(", ");
        if (mode === "skip") {
            note("conflict", line, student.isu_id, `В базе другие данные (${fields}) — оставлены данные из базы`);
            return;
        }
        const { isu_id, ...body } = student;
        try {
            await callBackend("PUT", studentPath(isu_id), { token, body, source });
            counts.updated++;
        } catch (error) {
            if (error.status !== 404) {
                throw error;
            }
            note("conflict", line, isu_id, "Студента удалили во время импорта — строка пропущена");
        }
    }

    async function handle(record) {
        if (!header) {
            try {
                header = parseHeader(record.fields);
            } catch (error) {
                throw new FatalImportError(`Строка 1: ${error.message}`);
            }
            return;
        }
        counts.rows++;
        const parsed = toStudentRequest(header, record);
        const isu = parsed.student?.isu_id ?? record.fields[header.indexOf("isu_id")]?.trim();
        if (parsed.error) {
            return note("error", record.line, isu, parsed.error);
        }
        if (seen.has(isu)) {
            return note("error", record.line, isu, `ИСУ уже был в строке ${seen.get(isu)} этого файла`);
        }
        seen.set(isu, record.line);

        try {
            await apply(record.line, parsed.student);
            networkErrors = 0;
        } catch (error) {
            if (error.status === 401 || error.status === 403) {
                throw new FatalImportError(error.status === 401 ? "Сессия истекла во время импорта" : error.message);
            }
            if (error.status === 0 || error.status >= 500) {
                networkErrors++;
                if (networkErrors >= MAX_NETWORK_ERRORS) {
                    throw new FatalImportError("Java-backend недоступен — импорт остановлен");
                }
            }
            note("error", record.line, isu, errorText(error));
        }
    }

    const writable = new Writable({
        objectMode: true,
        // Буфер на 16 строк: дальше разбор файла ждёт, пока Java ответит по уже прочитанным
        highWaterMark: 16,
        write(record, encoding, callback) {
            handle(record).then(() => {
                job.progress.rows = counts.rows;
                job.progress.bytes = parser.bytesIn;
                reportProgress(job);
                callback();
            }, callback);
        },
    });
    return { writable, counts };
}

async function run(job, session, upload) {
    const parser = new CsvParser();
    const { writable, counts } = createImporter(job, session, parser);
    job.phase = "processing";

    let status = "done";
    let message = null;
    try {
        await pipeline(upload, parser, writable);
        job.progress.bytes = parser.bytesIn;
        if (counts.rows === 0) {
            status = "failed";
            message = "В файле нет строк со студентами";
        }
    } catch (error) {
        // Уже обработанные строки остаются в базе: импорт частичный, отчёт показывает, где остановились
        status = "failed";
        message = error instanceof CsvError ? `Строка ${error.line}: ${error.message}` : error.message;
    } finally {
        running = null;
    }

    finishJob(job, status, { summary: counts, message });
    await publish([{
        id: job.id,
        at: new Date().toISOString(),
        actor: job.owner,
        action: "import",
        source: "csv",
        summary: { ...counts, status, message, file_name: job.params.file_name, mode: job.params.mode },
    }]).catch((error) => console.error("Итог импорта не записан в журнал:", error));
}

// import.start { file_name, size, mode } → { job_id }. Сам файл клиент передаёт следом по каналу file
export function startImport(session, { file_name, size, mode }) {
    if (typeof file_name !== "string" || file_name.length === 0 || file_name.length > 200) {
        throw badRequest("Нужно имя файла");
    }
    if (!Number.isInteger(size) || size <= 0) {
        throw badRequest("Файл пустой");
    }
    if (size > MAX_FILE_BYTES) {
        throw badRequest(`Файл больше ${MAX_FILE_BYTES / 1024 / 1024} МБ`);
    }
    if (!MODES.includes(mode)) {
        throw badRequest("Режим — skip (пропускать существующих) или overwrite (перезаписывать)");
    }
    if (running) {
        throw conflict(`Уже идёт импорт файла ${running.params.file_name} (${running.owner}). Дождитесь окончания`);
    }

    if (session.upload || session.expectedUpload) throw conflict("Дождитесь завершения загрузки");
    const job = createJob("import", session.user.username, { file_name, size, mode });
    running = job;

    const timer = setTimeout(() => {
        if (job.phase === "upload") {
            running = null;
            session.expectedUpload = null;
            finishJob(job, "failed", { message: "Файл не начал загружаться" });
        }
    }, UPLOAD_START_TIMEOUT_MS);

    session.expectUpload(job.id, size, (upload) => {
        clearTimeout(timer);
        run(job, session, upload);
    }, error => {
        clearTimeout(timer);
        running = null;
        finishJob(job, "failed", { message: error.message });
    });
    return { job_id: job.id };
}
