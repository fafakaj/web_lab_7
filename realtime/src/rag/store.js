import { DatabaseSync } from 'node:sqlite';
import { unlink } from 'node:fs/promises';
import { createRanker } from './ranker.js';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { archiveRecords, archiveWindow, chunks, dateOf, messageOf } from './archive.js';
import { answer, embed, embedModel } from './models.js';
import { badRequest, conflict } from '../errors.js';

export function openArchive(dir) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(join(dir, 'archive.sqlite'));
    db.exec(
        'PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, json TEXT NOT NULL); CREATE TABLE IF NOT EXISTS source (gen TEXT,id INTEGER,author TEXT,date TEXT,day TEXT,text TEXT,price TEXT,PRIMARY KEY(gen,id)); CREATE TABLE IF NOT EXISTS fragment (gen TEXT,id INTEGER,part TEXT,vector BLOB); CREATE INDEX IF NOT EXISTS frag_gen ON fragment(gen,id)',
    );
    const read = (key) =>
        JSON.parse(db.prepare('SELECT json FROM state WHERE key=?').get(key)?.json || 'null');
    const write = (key, value) =>
        db.prepare('INSERT OR REPLACE INTO state VALUES (?,?)').run(key, JSON.stringify(value));
    const rank = createRanker(join(dir, 'archive.sqlite'));
    let buildingPath, retiredPath;
    function releaseUpload(path) {
        if (path === buildingPath) retiredPath = path;
        else unlink(path).catch(() => {});
    }
    const events = new EventEmitter();
    let job = read('job'),
        active = read('active');
    function update(values) {
        Object.assign(job, values);
        write('job', job);
        events.emit('change');
    }
    function clean() {
        for (const table of ['fragment', 'source'])
            db.prepare('DELETE FROM ' + table + ' WHERE gen != ?').run(active?.id || '');
    }
    if (job && ['queued', 'running'].includes(job.status))
        update({ status: 'failed', error: 'Сервис перезапустился во время сборки' });
    clean();
    const status = (admin) => ({ active, phase: job?.status || 'idle', ...(admin ? { job } : {}) });
    const insertSource = db.prepare('INSERT OR IGNORE INTO source VALUES (?,?,?,?,?,?,?)');
    const insertPart = db.prepare('INSERT INTO fragment VALUES (?,?,?,NULL)');
    const setVector = db.prepare('UPDATE fragment SET vector=? WHERE rowid=?');
    async function build(path) {
        const id = job.id;
        try {
            update({ status: 'running', stage: 'Очистка переписки' });
            let raw = 0,
                count = 0,
                total = 0,
                first = null,
                last = null,
                title;
            const pending = [];
            function flushSources() {
                db.exec('BEGIN');
                try {
                    for (const m of pending) {
                        if (!insertSource.run(id,m.id,m.author,m.date,m.day,m.text,m.price).changes) continue;
                        count++;
                        for (const part of chunks(m.text)) {
                            insertPart.run(id,m.id,part);
                            total++;
                        }
                    }
                    db.exec('COMMIT');
                } catch (error) {
                    db.exec('ROLLBACK');
                    throw error;
                }
                pending.length = 0;
            }
            for await (const r of archiveRecords(path,name=>{title=name;})) {
                raw++;
                const parsed = dateOf(r);
                if (parsed) {
                    if (!first || parsed.day < first) first = parsed.day;
                    if (!last || parsed.day > last) last = parsed.day;
                }
                const m = messageOf(r,parsed);
                if (m) pending.push(m);
                if (pending.length >= 256) flushSources();
            }
            flushSources();
            if (!total) throw badRequest('В выгрузке нет текстовых сообщений');
            update({ stage: 'Строю эмбеддинги', total });
            const batch = db.prepare(
                'SELECT rowid,part FROM fragment WHERE gen=? AND rowid>? ORDER BY rowid LIMIT 16',
            );
            let cursor = 0;
            while (true) {
                const rows = batch.all(id, cursor);
                if (!rows.length) break;
                const vectors = await embed(rows.map((r) => r.part.replace(/\s+/g, ' ')));
                db.exec('BEGIN');
                try {
                    rows.forEach((row, i) => setVector.run(Buffer.from(vectors[i].buffer), row.rowid));
                    db.exec('COMMIT');
                } catch (e) {
                    db.exec('ROLLBACK');
                    throw e;
                }
                cursor = rows.at(-1).rowid;
                update({ done: job.done + rows.length });
            }
            const next = {
                id,
                title,
                first,
                last,
                since: archiveWindow(last),
                raw,
                count,
                excluded: raw - count,
                total,
                model: embedModel,
                built: new Date().toISOString(),
            };
            db.exec('BEGIN');
            try {
                write('active', next);
                const finished = { ...job, status: 'done', stage: 'Индекс готов' };
                write('job', finished);
                db.exec('COMMIT');
                active = next;
                job = finished;
            } catch (e) {
                db.exec('ROLLBACK');
                throw e;
            }
            events.emit('change');
        } catch (e) {
            update({ status: 'failed', stage: 'Ошибка сборки', error: e.message });
        } finally {
            buildingPath = null;
            if (retiredPath) { releaseUpload(retiredPath); retiredPath = null; }
            clean();
        }
    }
    function start(upload) {
        if (job && ['running', 'queued'].includes(job.status)) return job;
        job = {
            id: randomUUID(),
            status: 'queued',
            stage: 'В очереди',
            done: 0,
            total: 0,
            file: upload.name,
            created: new Date().toISOString(),
        };
        update({});
        buildingPath = upload.path;
        setImmediate(() => build(upload.path));
        return job;
    }
    async function search(question, filters = {}, k = 5) {
        if (typeof question !== 'string' || !question.trim() || question.length > 1500)
            throw badRequest('Введите вопрос до 1500 символов');
        if (!active) throw conflict('Индекса пока нет');
        const model = active.model;
        const [q] = await embed(
            ['Instruct: Retrieve Russian classifieds relevant to this question\nQuery: ' + question],
            model,
        );
        const snapshot = active;
        if (snapshot.model !== model) throw conflict('Индекс обновлён. Повторите вопрос');
        const top = await rank(snapshot, q, filters, k);
        if (snapshot !== active) throw conflict('Индекс обновлён. Повторите вопрос');
        const fetchHit = db.prepare(
            'SELECT s.id,s.author,s.date,s.text,f.part FROM fragment f JOIN source s ON s.gen=f.gen AND s.id=f.id WHERE f.rowid=?',
        );
        const hits = top.map((r) => fetchHit.get(r));
        if (!hits.length) return { answer: 'По этим фильтрам объявлений нет.', sources: [], retrieved: [] };
        const response = await answer(question, hits);
        return { ...response, retrieved: hits.map((h) => h.id) };
    }
    return { start, status, search, events, read, write, releaseUpload };
}
