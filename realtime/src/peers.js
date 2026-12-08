import { randomUUID } from 'node:crypto';
import { PassThrough, Writable } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { authenticate, cookieToken } from './auth.js';
import { ApiError, badRequest, conflict, forbidden, toApiError } from './errors.js';

const sessions = new Map();
const methods = new Map();
const AUDIT_BATCH = 50;
const CHUNK = 64 * 1024;
export function registerMethod(name, options) {
    methods.set(name, options);
}
export function findSession(id) {
    return sessions.get(id);
}

class Session {
    constructor(socket, user, token) {
        this.socket = socket;
        this.user = user;
        this.token = token;
        this.id = randomUUID();
        this.inFlight = 0;
        this.fileQueue = Promise.resolve();
        this.alive = true;
        this.ragSubscribed = false;
        this.upload = null;
        this.expectedUpload = null;
        socket.on('pong', () => {
            this.alive = true;
        });
        socket.on('error', () => socket.terminate());
        socket.on('close', () => {
            sessions.delete(this.id);
            this.abortUpload(new Error('Соединение прервано во время передачи'));
        });
        socket.on('message', (data, binary) => {
            if (binary) return this.receiveChunk(data);
            let message;
            try {
                message = JSON.parse(data);
            } catch {
                socket.close(1007, 'Invalid JSON');
                return;
            }
            if (message?.type === 'request') this.command(message);
            else if (message?.type === 'ping') this.send({ type: 'pong', t: message.t });
            else if (message?.kind) this.fileControl(message);
        });
    }
    get authorized() {
        return this.user.expiresAt > Date.now();
    }
    send(message) {
        if (this.socket.readyState !== WebSocket.OPEN) return false;
        if (this.socket.bufferedAmount > 2 * 1024 * 1024) {
            this.close();
            return false;
        }
        this.socket.send(JSON.stringify(message));
        return true;
    }
    event(name, data) {
        if (this.authorized) this.send({ type: 'event', name, data });
    }
    renew(user, token) {
        if (user.username !== this.user.username) throw forbidden('Другой владелец сессии');
        this.user = user;
        this.token = token;
    }
    notifyExpired() {
        this.send({ type: 'event', name: 'auth.expired', data: {} });
    }
    close() {
        this.socket.terminate();
    }
    async command(request) {
        const { id, method, params } = request;
        if (++this.inFlight > 16) {
            this.inFlight--;
            this.send({
                type: 'response',
                id,
                ok: false,
                error: new ApiError(429, 'BUSY', 'Слишком много одновременных запросов').toJSON(),
            });
            return;
        }
        try {
            const route = methods.get(method);
            if (!route) {
                throw badRequest(`Неизвестный метод ${method}`);
            }
            // Авторизация каждой команды, а не только при подключении
            if (!this.authorized) {
                throw new ApiError(401, 'AUTH_EXPIRED', 'Срок действия входа истёк, продлеваю сессию');
            }
            if (route.role && this.user.role !== route.role) {
                throw forbidden(`Команда ${method} доступна только роли ${route.role}`);
            }
            const result = await route.handler(this, params ?? {});
            if (!this.authorized) throw new ApiError(401, 'UNAUTHORIZED', 'Сессия истекла');
            this.send({ type: 'response', id, ok: true, result: result ?? null });
        } catch (error) {
            this.send({ type: 'response', id, ok: false, error: toApiError(error).toJSON() });
        } finally {
            this.inFlight--;
        }
    }

    expectUpload(jobId, size, start, onAbort) {
        if (this.expectedUpload || this.upload) throw conflict('Дождитесь завершения загрузки');
        this.expectedUpload = { jobId, size, start, onAbort };
    }
    abortUpload(error) {
        this.expectedUpload?.onAbort?.(error);
        this.expectedUpload = null;
        if (!this.upload) return;
        const { jobId, stream } = this.upload;
        this.upload = null;
        clearTimeout(this.uploadTimer);
        stream.destroy(error);
        this.send({ kind: 'error', job_id: jobId, message: error.message });
    }
    fileControl(control) {
        const jobId = control.job_id;
        if (!this.authorized || this.user.role !== 'ADMIN') {
            this.abortUpload(new Error('Требуется действующая сессия администратора'));
            this.send({ kind: 'error', job_id: jobId, message: 'Нет доступа к загрузке' });
            return;
        }
        if (control.kind === 'begin') {
            const expected = this.expectedUpload;
            if (!expected || expected.jobId !== jobId || this.upload) {
                this.send({ kind: 'error', job_id: jobId, message: 'Загрузка не ожидается' });
                return;
            }
            this.expectedUpload = null;
            const stream = new PassThrough({ highWaterMark: CHUNK * 4 });
            this.upload = { ...expected, stream, received: 0 };
            stream.on('error', (error) => {
                if (this.upload?.stream === stream) this.abortUpload(error);
            });
            this.uploadTimer = setTimeout(() => this.abortUpload(badRequest('Передача остановилась')), 60000);
            this.uploadTimer.unref();
            expected.start(stream);
        } else if (this.upload?.jobId === jobId) {
            if (control.kind === 'abort' || this.upload.received !== this.upload.size) {
                this.abortUpload(badRequest('Передача прервана или размер файла не совпал'));
            } else if (control.kind === 'end') {
                clearTimeout(this.uploadTimer);
                this.upload.stream.end();
                this.upload = null;
            }
        }
    }
    receiveChunk(bytes) {
        const upload = this.upload;
        if (!upload) return this.socket.close(1008, 'Unexpected file data');
        if (!this.authorized || this.user.role !== 'ADMIN' || bytes.length > upload.size - upload.received) {
            return this.abortUpload(new Error('Доступ истёк или превышен заявленный размер'));
        }
        this.uploadTimer.refresh();
        upload.received += bytes.length;
        const received = upload.received;
        if (
            !upload.stream.write(bytes, (error) => {
                if (!error) this.send({ kind: 'ack', job_id: upload.jobId, bytes: received });
            })
        ) {
            this.socket.pause();
            const resume = () => this.socket.resume();
            upload.stream.once('drain', resume);
            upload.stream.once('close', resume);
            upload.stream.once('drain', () => upload.stream.off('close', resume));
        }
    }
    sendFile(meta, write) {
        const task = this.fileQueue.then(async () => {
            let bytes = 0;
            const writable = new Writable({
                write: (chunk, encoding, callback) => {
                    if (!this.authorized || this.socket.readyState !== WebSocket.OPEN)
                        return callback(new Error('Сессия прервана при передаче файла'));
                    bytes += chunk.length;
                    this.socket.send(chunk, { binary: true }, callback);
                },
            });
            this.send({ kind: 'begin', ...meta });
            try {
                await write(writable);
            } catch (error) {
                this.send({ kind: 'abort', job_id: meta.job_id, message: error.message });
                throw error;
            }
            this.send({ kind: 'end', job_id: meta.job_id, bytes });
        });
        this.fileQueue = task.catch(() => {});
        return task;
    }
}

export function attachWebSocket(server, checkOrigin) {
    const ws = new WebSocketServer({ noServer: true, maxPayload: CHUNK, perMessageDeflate: false });
    server.on('upgrade', async (req, socket, head) => {
        socket.on('error', () => {});
        try {
            if (req.url !== '/realtime/ws') return socket.destroy();
            checkOrigin(req);
            const token = cookieToken(req),
                user = await authenticate(token);
            ws.handleUpgrade(req, socket, head, (connection) => {
                const own = [...sessions.values()].filter((s) => s.user.username === user.username);
                if (own.length >= 10) own[0].close();
                const session = new Session(connection, user, token);
                sessions.set(session.id, session);
            });
        } catch (e) {
            socket.end('HTTP/1.1 ' + (e.status || 403) + ' Rejected\r\nConnection: close\r\n\r\n');
        }
    });
    const timer = setInterval(() => {
        for (const s of sessions.values()) {
            if (!s.alive || s.user.expiresAt + 60000 < Date.now()) {
                s.close();
                continue;
            }
            s.alive = false;
            s.socket.ping();
        }
    }, 30000);
    timer.unref();
    server.once('close', () => {
        clearInterval(timer);
        ws.close();
    });
}
export function broadcastRag(store) {
    for (const s of sessions.values())
        if (s.ragSubscribed && s.authorized) s.event('rag', store.status(s.user.role === 'ADMIN'));
}
function chunks(items, size) {
    const result = [];
    for (let i = 0; i < items.length; i += size) {
        result.push(items.slice(i, i + size));
    }
    return result;
}

// Новые записи журнала — всем подключённым ADMIN с действующим входом
export function broadcastAudit(entries) {
    for (const session of sessions.values()) {
        if (session.user.role !== 'ADMIN') {
            continue;
        }
        if (!session.authorized) {
            session.notifyExpired();
            continue;
        }
        for (const batch of chunks(entries, AUDIT_BATCH)) {
            session.event('audit', { entries: batch });
        }
    }
}

// Событие во все вкладки одного пользователя (прогресс его заданий)
export function sendToUser(username, name, data) {
    for (const session of sessions.values()) {
        if (session.authorized && session.user.username === username) {
            session.event(name, data);
        }
    }
}

export function closeAll(reason) {
    for (const session of [...sessions.values()]) {
        session.close(reason);
    }
}
