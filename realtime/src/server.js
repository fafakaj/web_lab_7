import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { ragService } from "./rag/service.js";
import { ACTIONS, audit } from "./audit.js";
import { authenticate, bearerToken, cookieToken } from "./auth.js";
import { config } from "./config.js";
import { ApiError, badRequest, forbidden, notFound, toApiError, unauthorized } from "./errors.js";
import { callBackend, studentPath } from "./backend.js";
import { acceptJavaEvents, revalidateFrontend } from "./events.js";
import { startExport } from "./jobs/export.js";
import { startImport } from "./jobs/import.js";
import { getJob, getReport, jobsOf } from "./jobs/jobs.js";
import { closeAll, attachWebSocket, findSession, registerMethod } from "./peers.js";

const MAX_BODY_BYTES = 1024 * 1024;
// Сколько пропущенных записей журнала отдать клиенту после переподключения
const MAX_MISSED = 100;

// ---------- HTTP-помощники ----------

function sendJson(response, status, body) {
    const json = JSON.stringify(body);
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(json);
}

async function readJson(request) {
    if (!request.headers["content-type"]?.startsWith("application/json")) {
        throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Ожидается Content-Type: application/json");
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
            throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Слишком большое тело запроса");
        }
        chunks.push(chunk);
    }
    try {
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
        throw badRequest("Тело запроса — не JSON");
    }
}

// Браузерные адреса /realtime/* принимают только запросы со страниц этого же сайта.
// Cookie с токеном браузер приложит и к запросу с чужого сайта — поэтому проверяем Origin
function checkOrigin(request) {
    const origin = request.headers.origin;
    let host = null;
    try {
        host = origin ? new URL(origin).host : null;
    } catch {
        // некорректный Origin
    }
    if (!host || host !== request.headers.host) {
        throw forbidden("Запрос с чужого сайта отклонён (Origin)");
    }
}

// Служебные адреса /internal/* — только для Java и Next внутри сети Docker (nginx их наружу не пускает)
function checkServiceKey(request) {
    const given = Buffer.from(request.headers["x-service-key"] ?? "");
    const expected = Buffer.from(config.serviceKey);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
        throw unauthorized("Неверный служебный ключ");
    }
}

function parseAuditQuery(url) {
    const query = Object.fromEntries(url.searchParams);
    const details = [];
    const page = query.page === undefined ? 1 : Number(query.page);
    const size = query.size === undefined ? 20 : Number(query.size);
    if (!Number.isInteger(page) || page < 1) {
        details.push({ field: "page", message: "Номер страницы — целое число от 1" });
    }
    if (!Number.isInteger(size) || size < 1 || size > 100) {
        details.push({ field: "size", message: "Размер страницы — от 1 до 100" });
    }
    if (query.isu_id && !/^[0-9]{6}$/.test(query.isu_id)) {
        details.push({ field: "isu_id", message: "ИСУ — ровно 6 цифр" });
    }
    if (query.action && !ACTIONS.includes(query.action)) {
        details.push({ field: "action", message: `Действие — одно из: ${ACTIONS.join(", ")}` });
    }
    if (query.actor && !/^[a-z0-9_]{1,32}$/.test(query.actor)) {
        details.push({ field: "actor", message: "Логин — латинские буквы, цифры и _" });
    }
    if (details.length > 0) {
        throw new ApiError(422, "VALIDATION_ERROR", "Некорректные параметры журнала", details);
    }
    return { isu_id: query.isu_id, action: query.action, actor: query.actor, page, size };
}

// ---------- маршруты ----------

ragService(join(config.dataDir, "rag"));
const routes = {
    "POST /realtime/auth": async (request) => {
        checkOrigin(request);
        const token = cookieToken(request);
        const user = await authenticate(token);
        const body = await readJson(request);
        const session = findSession(body?.session);
        if (!session) {
            throw notFound("WebSocket-сессия не найдена");
        }
        request.username = user.username;
        session.renew(user, token);
        return [204, null];
    },

    // События изменений студентов от Java (transactional outbox)
    "POST /internal/events": async (request) => {
        checkServiceKey(request);
        return [200, await acceptJavaEvents(await readJson(request))];
    },

    // Журнал для SSR страницы /audit: Next-сервер передаёт access-токен пользователя
    "GET /api/audit": async (request, url) => {
        const user = await authenticate(bearerToken(request));
        request.username = user.username;
        if (user.role !== "ADMIN") {
            throw forbidden("Журнал действий доступен только ADMIN");
        }
        return [200, audit.list(parseAuditQuery(url))];
    },

    "GET /health": async () => [200, { status: "UP", last_seq: audit.lastSeq }],
};

// ---------- методы протокола WebSocket ----------

// hello { last_seq } — первое сообщение после подключения и после переподключения.
// last_seq — последняя запись журнала, которую клиент видел: ADMIN получает пропущенные
registerMethod("hello", {
    handler: (session, { last_seq }) => {
        const isAdmin = session.user.role === "ADMIN";
        const missed = isAdmin && Number.isInteger(last_seq) && last_seq >= 0 ? audit.since(last_seq, MAX_MISSED) : [];
        return {
            session: session.id,
            user: { username: session.user.username, role: session.user.role },
            last_seq: audit.lastSeq,
            missed,
            jobs: jobsOf(session.user.username),
        };
    },
});
for (const [command, verb] of Object.entries({create: "POST", update: "PUT", delete: "DELETE"})) {
    registerMethod("student." + command, { role: "ADMIN", async handler(session, {isu, fields}) {
        if (typeof isu !== "string" || !/^\d{6}$/.test(isu)) throw badRequest("ИСУ — шесть цифр");
        const path = verb === "POST" ? "/requests" : studentPath(isu);
        const body = verb === "POST" ? {...fields, isu_id: isu} : verb === "PUT" ? fields : undefined;
        const result = await callBackend(verb, path, { token: session.token, body, source: "form" });
        await revalidateFrontend([{isu_id: isu}]);
        return result;
    }});
}
registerMethod("student.get", { handler(session, {isu}) {
    if (typeof isu !== "string" || !/^\d{6}$/.test(isu)) throw badRequest("ИСУ — шесть цифр");
    return callBackend("GET", studentPath(isu), {token: session.token});
}});
registerMethod("students.list", { handler(session, params) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== ""));
    return callBackend("GET", "/requests?" + query, {token: session.token});
}});
registerMethod("audit.list", { role: "ADMIN", handler(_, params) {
    return audit.list(parseAuditQuery({searchParams: new URLSearchParams(params)}));
}});
registerMethod("export.start", { handler: startExport });
registerMethod("import.start", { role: "ADMIN", handler: startImport });
registerMethod("job.get", { handler: getJob });
registerMethod("job.report", { handler: getReport });

// ---------- сервер ----------

const server = createServer(async (request, response) => {
    const started = Date.now();
    const url = new URL(request.url, "http://localhost");
    const route = routes[`${request.method} ${url.pathname}`];
    let status;
    try {
        if (!route) {
            throw notFound(`Нет обработчика ${request.method} ${url.pathname}`);
        }
        const [code, body] = await route(request, url);
        status = code;
        if (body === null) {
            response.writeHead(code).end();
        } else {
            sendJson(response, code, body);
        }
    } catch (error) {
        const apiError = toApiError(error);
        // Java недоступна — для клиента это 502, а не «нужно войти»
        status = apiError.status === 0 ? 502 : apiError.status;
        sendJson(response, status, { error: { ...apiError.toJSON(), status } });
    }
    if (url.pathname !== "/health") {
        console.log(`${request.method} ${url.pathname} -> ${status} (${Date.now() - started} мс, пользователь: ${request.username ?? "-"})`);
    }
});

attachWebSocket(server, checkOrigin);
await audit.open(config.dataDir);
server.listen(config.port, process.env.LISTEN_HOST, () => {
    console.log(`Realtime-сервис: WebSocket /realtime/ws, порт ${config.port}`);
});

async function shutdown(signal) {
    console.log(`${signal}: остановка`);
    server.close();
    closeAll("остановка сервиса");
    await audit.close();
    process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
