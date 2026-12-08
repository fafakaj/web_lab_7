import { ApiError } from "./errors.js";

const RECONNECT_MIN_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
const OPEN_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 15_000;
const PING_INTERVAL_MS = 5_000;
// Сервер не ответил на столько ping подряд — соединение мёртвое, переподключаемся
const MAX_MISSED_PINGS = 4;
// Access-токен живёт 15 минут: продлеваем привязку сессии заранее
const RENEW_INTERVAL_MS = 5 * 60_000;
// Загрузка файла: куски по 16 КБ, в пути без подтверждения — не больше окна
const UPLOAD_CHUNK = 16 * 1024;
const UPLOAD_WINDOW = 256 * 1024;

export class RealtimeError extends ApiError {
    constructor({ status = 0, code = "NETWORK", message = "Нет соединения с сервисом", details = [] } = {}) {
        super(status, code, message, details);
    }
}

async function postJson(url, body) {
    try {
        return await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            credentials: "same-origin",
        });
    } catch {
        throw new RealtimeError();
    }
}

// Next-middleware обновляет cookie access_token, если он истекает. /session — пустой ответ,
// нужный только ради этого: после него cookie свежая
async function refreshCookie() {
    const response = await fetch("/session", { cache: "no-store", credentials: "same-origin" }).catch(() => null);
    if (!response) {
        throw new RealtimeError();
    }
    if (!response.ok && response.status !== 401) throw await readError(response);
    if (response.status === 401) {
        throw new RealtimeError({ status: 401, code: "UNAUTHORIZED", message: "Сессия истекла — войдите заново" });
    }
}

async function readError(response) {
    const data = await response.json().catch(() => null);
    return new RealtimeError(data?.error ?? { status: response.status, code: "UNKNOWN", message: `Ошибка сервиса (код ${response.status})` });
}

export class RealtimeClient {
    constructor() {
        this.status = "offline";
        this.listeners = new Map();
        this.requests = new Map();
        this.nextId = 1;
        this.lastSeq = null;
        this.sessionId = null;
        this.stopped = true;
        this.attempt = 0;
        this.downloads = new Map();
        this.upload = null;
        this.missedPings = 0;
    }

    // События: status, rtt, audit (записи журнала), job (прогресс заданий), file (скачанный файл), hello
    on(name, callback) {
        if (!this.listeners.has(name)) {
            this.listeners.set(name, new Set());
        }
        this.listeners.get(name).add(callback);
        return () => this.listeners.get(name).delete(callback);
    }

    emit(name, data) {
        this.listeners.get(name)?.forEach((callback) => callback(data));
    }

    setStatus(status) {
        if (this.status !== status) {
            this.status = status;
            this.emit("status", status);
        }
    }

    start() {
        if (!this.stopped) {
            return;
        }
        this.stopped = false;
        this.connect();
    }

    stop() {
        this.stopped = true;
        clearTimeout(this.reconnectTimer);
        this.teardown(new RealtimeError({ message: "Соединение закрыто" }));
        this.setStatus("offline");
    }

    // ---------- соединение ----------

    async connect() {
        this.setStatus("connecting");
        const attempt = {};
        this.connection = attempt;
        try {
            await refreshCookie();
            if (this.connection !== attempt) return;
            const url = new URL("/realtime/ws", location.href);
            url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
            const socket = new WebSocket(url);
            this.socket = socket;
            socket.binaryType = "arraybuffer";
            socket.onclose = () => this.onDisconnect(attempt, "сокет закрыт");
            socket.onerror = () => this.onDisconnect(attempt, "ошибка подключения");
            this.openTimer = setTimeout(() => this.onDisconnect(attempt, "тайм-аут"), OPEN_TIMEOUT_MS);
            socket.onmessage = ({ data }) => {
                if (typeof data !== "string") return this.onFileMessage(data);
                const message = JSON.parse(data);
                if (message.kind) this.onFileMessage(message);
                else if (message.type === "pong") this.onPong(message);
                else this.onApiMessage(message);
            };
            socket.onopen = async () => {
                clearTimeout(this.openTimer);
                try {
                    await this.hello();
                    if (this.connection !== attempt) return;
                    this.attempt = this.missedPings = 0;
                    this.setStatus("online");
                    this.startTimers();
                } catch (error) {
                    this.onDisconnect(attempt, error.message);
                }
            };
        } catch (error) {
            if (this.connection !== attempt) return;
            if (error.status === 401) this.stop();
            else this.onDisconnect(attempt, error.message);
        }
    }

    // Первое сообщение. last_seq — последняя запись журнала, которую мы видели:
    // после переподключения сервер вернёт пропущенные (missed)
    async hello() {
        const result = await this.request("hello", { last_seq: this.lastSeq });
        // Первое подключение (историю не показываем) или журнал на сервере начат заново (удалён том)
        if (this.lastSeq === null || result.last_seq < this.lastSeq) {
            this.lastSeq = result.last_seq;
        }
        this.sessionId = result.session;
        this.acceptAudit(result.missed, true);
        this.emit("hello", result);
    }

    onDisconnect(pc, reason) {
        if (this.connection !== pc) {
            return;
        }
        this.teardown(new RealtimeError({ message: `Соединение потеряно (${reason})` }));
        if (this.stopped) {
            return;
        }
        this.setStatus("reconnecting");
        // Экспоненциальная пауза со случайной добавкой: после перезапуска сервиса клиенты
        // не переподключаются все в одну и ту же секунду
        const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * 2 ** this.attempt) * (0.75 + Math.random() / 2);
        this.attempt++;
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => this.connect(), delay);
    }

    teardown(error) {
        clearInterval(this.pingTimer);
        clearInterval(this.renewTimer);
        clearTimeout(this.openTimer);
        this.connection = null;
        const socket = this.socket;
        this.socket = null;
        if (socket) {
            socket.onopen = socket.onclose = socket.onmessage = socket.onerror = null;
            socket.close();
        }
        for (const { reject, timer } of this.requests.values()) {
            clearTimeout(timer);
            reject(error);
        }
        this.requests.clear();
        for (const [jobId] of this.downloads) {
            this.emit("file", { job_id: jobId, error: error.message });
        }
        this.downloads.clear();
        if (this.upload) {
            this.upload.reject(error);
            this.upload = null;
        }
    }

    startTimers() {
        clearInterval(this.pingTimer);
        clearInterval(this.renewTimer);
        this.sendPing();
        this.pingTimer = setInterval(() => this.sendPing(), PING_INTERVAL_MS);
        this.renewTimer = setInterval(() => this.renew().catch(() => null), RENEW_INTERVAL_MS);
    }

    sendPing() {
        if (this.missedPings >= MAX_MISSED_PINGS) {
            this.onDisconnect(this.connection, "сервер не отвечает на ping");
            return;
        }
        if (this.socket?.readyState === WebSocket.OPEN) {
            this.missedPings++;
            this.socket.send(JSON.stringify({ type: "ping", t: Date.now() }));
        }
    }

    onPong({ t }) {
        this.missedPings = 0;
        this.emit("rtt", Date.now() - t);
    }

    async renew() {
        await refreshCookie();
        const response = await postJson("/realtime/auth", { session: this.sessionId });
        if (!response.ok) {
            throw await readError(response);
        }
    }

    // ---------- запросы и события ----------

    request(method, params = {}, retry = true) {
        if (this.socket?.readyState !== WebSocket.OPEN) {
            return Promise.reject(new RealtimeError());
        }
        const id = this.nextId++;
        const promise = new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.requests.delete(id);
                reject(new RealtimeError({ code: "TIMEOUT", message: "Сервис не ответил вовремя" }));
            }, method === "rag.ask" || method === "rag.upload.finish" ? 510_000 : REQUEST_TIMEOUT_MS);
            this.requests.set(id, { resolve, reject, timer });
        });
        this.socket.send(JSON.stringify({ type: "request", id, method, params }));
        // Вход истёк между продлениями: продлеваем и повторяем команду один раз
        return promise.catch(async (error) => {
            if (retry && error.code === "AUTH_EXPIRED") {
                await this.renew();
                return this.request(method, params, false);
            }
            throw error;
        });
    }

    onApiMessage(message) {
        if (message.type === "response") {
            const pending = this.requests.get(message.id);
            if (pending) {
                this.requests.delete(message.id);
                clearTimeout(pending.timer);
                if (message.ok) {
                    pending.resolve(message.result);
                } else {
                    pending.reject(new RealtimeError(message.error));
                }
            }
        } else if (message.type === "event") {
            this.onEvent(message.name, message.data);
        }
    }

    onEvent(name, data) {
        if (name === "audit") {
            this.acceptAudit(data.entries, false);
        } else if (name === "auth.expired") {
            // Пока вход не продлён, уведомления не приходят. После продления догоняем пропущенное
            this.renew().then(() => this.hello()).catch(() => null);
        } else {
            this.emit(name, data);
        }
    }

    // seq растёт монотонно: повтор (уже видели) отбрасываем, так что replay после переподключения
    // и обычное событие не покажут одно уведомление дважды
    acceptAudit(entries, replayed) {
        const fresh = (entries ?? []).filter((entry) => this.lastSeq === null || entry.seq > this.lastSeq);
        if (fresh.length === 0) {
            return;
        }
        this.lastSeq = fresh.at(-1).seq;
        this.emit("audit", { entries: fresh, replayed });
    }

    // ---------- файлы ----------

    onFileMessage(data) {
        if (data instanceof ArrayBuffer) {
            for (const download of this.downloads.values()) {
                download.chunks.push(data);
                download.bytes += data.byteLength;
            }
            return;
        }
        const control = data;
        if (control.kind === "begin") {
            this.downloads.set(control.job_id, { name: control.name, type: control.type, chunks: [], bytes: 0 });
        } else if (control.kind === "end" || control.kind === "abort") {
            const download = this.downloads.get(control.job_id);
            this.downloads.delete(control.job_id);
            if (download && control.kind === "end") {
                const blob = new Blob(download.chunks, { type: `${download.type};charset=utf-8` });
                this.emit("file", { job_id: control.job_id, name: download.name, blob });
            } else {
                this.emit("file", { job_id: control.job_id, error: control.message ?? "Передача прервана" });
            }
        } else if (control.kind === "ack" && this.upload?.jobId === control.job_id) {
            this.upload.acked = control.bytes;
            this.upload.wake?.();
        } else if (control.kind === "error" && this.upload?.jobId === control.job_id) {
            this.upload.reject(new RealtimeError({ message: control.message }));
            this.upload = null;
        }
    }

    // Отправка файла на сервер кусками. Не больше UPLOAD_WINDOW байт без подтверждения:
    // сервер подтверждает, только когда успевает разбирать — это и есть backpressure
    async sendFile(jobId, file, onProgress) {
        if (this.socket?.readyState !== WebSocket.OPEN || this.upload) throw new RealtimeError({ message: "Передача сейчас недоступна" });
        const channel = this.socket;
        const upload = { jobId, acked: 0, wake: null };
        const failed = new Promise((resolve, reject) => {
            upload.reject = reject;
        });
        failed.catch(() => null);
        this.upload = upload;
        channel.send(JSON.stringify({ kind: "begin", job_id: jobId }));

        let sent = 0;
        const waitAck = () => new Promise(resolve => { upload.wake = resolve; });
        try {
            while (sent < file.size) {
                while (sent - upload.acked >= UPLOAD_WINDOW) await Promise.race([waitAck(), failed]);
                const chunk = await file.slice(sent, sent + UPLOAD_CHUNK).arrayBuffer();
                if (this.upload !== upload) throw new RealtimeError();
                channel.send(chunk);
                sent += chunk.byteLength;
                onProgress?.(sent);
            }
            channel.send(JSON.stringify({ kind: "end", job_id: jobId }));
        } catch (error) {
            if (channel.readyState === WebSocket.OPEN) channel.send(JSON.stringify({ kind: "abort", job_id: jobId }));
            throw error;
        } finally {
            if (this.upload === upload) {
                this.upload = null;
            }
        }
    }
}
