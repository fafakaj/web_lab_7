import { join } from 'node:path';
import { createWriteStream } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { badRequest, conflict } from '../errors.js';
import { registerMethod, broadcastRag } from '../peers.js';
import { archiveRecords } from './archive.js';
import { openArchive } from './store.js';

export function ragService(dir) {
    const store = openArchive(dir);
    const uploadKey = (session) => 'upload:' + session.user.username;

    registerMethod('rag.status', {
        handler(session) {
            session.ragSubscribed = true;
            const snapshot = store.status(session.user.role === 'ADMIN');
            if (session.user.role === 'ADMIN') {
                const saved = store.read(uploadKey(session));
                if (saved) snapshot.upload = { name: saved.name, token: saved.token, count: saved.count };
            }
            return snapshot;
        },
    });
    registerMethod('rag.unsubscribe', {
        handler(session) {
            session.ragSubscribed = false;
        },
    });
    store.events.on('change', () => broadcastRag(store));
    let questions = 0;
    registerMethod('rag.ask', {
        async handler(_, { question, filters }) {
            if (questions >= 4) throw conflict('Модель обрабатывает вопросы. Повторите чуть позже');
            questions++;
            try {
                return await store.search(question, filters || {});
            } finally {
                questions--;
            }
        },
    });
    registerMethod('rag.start', {
        role: 'ADMIN',
        handler(session, { token }) {
            const upload = store.read(uploadKey(session));
            if (!upload || token !== upload.token) throw badRequest('Сначала выберите JSON заново');
            return store.start(upload);
        },
    });
    async function save(session, stream, name, token) {
        const path = join(dir, token + '.json');
        try {
            await pipeline(stream, createWriteStream(path, { mode: 0o600, flags: 'wx' }));
            let count = 0;
            for await (const record of archiveRecords(path)) count++;
            if (!session.authorized || session.user.role !== 'ADMIN') throw badRequest('Сессия истекла');
            const saved = { name, count, token };
            const key = uploadKey(session);
            const previous = store.read(key);
            store.write(key, { ...saved, path });
            if (previous) store.releaseUpload(previous.path);
            return saved;
        } catch (error) {
            await unlink(path).catch(() => {});
            throw error;
        }
    }
    registerMethod('rag.upload.begin', {
        role: 'ADMIN',
        handler(session, { name, size }) {
            if (
                typeof name !== 'string' ||
                !name.trim() ||
                !Number.isSafeInteger(size) ||
                size < 1 ||
                size > 512 * 1024 * 1024
            )
                throw badRequest('Выберите непустой JSON размером до 512 МиБ');
            if (session.ragUpload?.pending) throw conflict('Дождитесь завершения загрузки');
            const id = randomUUID();
            const transfer = { id, pending: true };
            let resolve, reject;
            transfer.result = new Promise((ok, fail) => {
                resolve = ok;
                reject = fail;
            });
            transfer.result.then(
                () => {
                    transfer.pending = false;
                },
                () => {
                    transfer.pending = false;
                },
            );
            session.expectUpload(
                id,
                size,
                (stream) => {
                    clearTimeout(timer);
                    resolve(save(session, stream, name.slice(0, 180), id));
                },
                (error) => {
                    clearTimeout(timer);
                    reject(error);
                },
            );
            const timer = setTimeout(() => {
                if (session.expectedUpload?.jobId === id)
                    session.abortUpload(new Error('Файл не начал загружаться'));
            }, 30000);
            timer.unref();
            session.ragUpload = transfer;
            return { job_id: id };
        },
    });
    registerMethod('rag.upload.finish', {
        role: 'ADMIN',
        handler(session, { job_id }) {
            if (!session.ragUpload || job_id !== session.ragUpload.id)
                throw badRequest('Загрузка не найдена');
            return session.ragUpload.result;
        },
    });
}
