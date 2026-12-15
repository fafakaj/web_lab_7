import { DatabaseSync } from 'node:sqlite';
import { unlink } from 'node:fs/promises';
import { createRanker } from './ranker.js';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { archiveRecords, archiveWindow, dateOf, messageOf } from './archive.js';
import { offers, amount, embeddingInput } from './offers.js';
import { setImmediate as yieldLoop } from 'node:timers/promises';
import { answer, embed, embedOffers, embedModel } from './models.js';
import { badRequest, conflict } from '../errors.js';

export function openArchive(dir, partition = offers) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(join(dir, 'archive.sqlite'));
    db.exec(
        'PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, json TEXT NOT NULL); CREATE TABLE IF NOT EXISTS source (gen TEXT,id INTEGER,author TEXT,date TEXT,day TEXT,text TEXT,price TEXT,PRIMARY KEY(gen,id)); CREATE TABLE IF NOT EXISTS fragment (gen TEXT,id INTEGER,part TEXT,vector BLOB); CREATE INDEX IF NOT EXISTS frag_gen ON fragment(gen,id)',
    );
    // Keep a legacy generation searchable while the first offer index is building.
    const columns = db.prepare('PRAGMA table_info(fragment)').all();
    if (!columns.some((c) => c.name === 'vector_count'))
        db.exec('ALTER TABLE fragment ADD COLUMN vector_count INTEGER NOT NULL DEFAULT 1');
    for (const column of ['meta', 'input']) {
        if (!columns.some((c) => c.name === column))
            db.exec('ALTER TABLE fragment ADD COLUMN ' + column + ' TEXT');
    }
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
    const insertPart = db.prepare(
        'INSERT INTO fragment(gen,id,part,meta,input,vector,vector_count) VALUES (?,?,?,?,?,?,?)',
    );
    const setVector = db.prepare('UPDATE fragment SET vector=?, vector_count=? WHERE rowid=?');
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
            const pending = [],
                messages = [];
            function flushSources() {
                db.exec('BEGIN');
                try {
                    for (const m of pending) {
                        if (!insertSource.run(id, m.id, m.author, m.date, m.day, m.text, m.price).changes)
                            continue;
                        count++;
                        messages.push(m);
                    }
                    db.exec('COMMIT');
                } catch (error) {
                    db.exec('ROLLBACK');
                    throw error;
                }
                pending.length = 0;
            }
            for await (const r of archiveRecords(path, (name) => {
                title = name;
            })) {
                raw++;
                const parsed = dateOf(r);
                if (parsed) {
                    if (!first || parsed.day < first) first = parsed.day;
                    if (!last || parsed.day > last) last = parsed.day;
                }
                const m = messageOf(r, parsed);
                if (m) pending.push(m);
                if (pending.length >= 256) flushSources();
            }
            flushSources();
            if (!count) throw badRequest('В выгрузке нет текстовых сообщений');
            update({ stage: 'Разбираю объявления и уточнения' });
            messages.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
            // Reuse only exact inputs with the same embedding model. Keep rowids, not vectors, in RAM.
            const cached = new Map();
            if (active?.model === embedModel && active.embeddingVersion === 2) {
                for (const row of db
                    .prepare('SELECT rowid,coalesce(input,part) AS input FROM fragment WHERE gen=?')
                    .iterate(active.id))
                    cached.set(row.input, row.rowid);
            }
            const cachedVector = db.prepare('SELECT vector,vector_count FROM fragment WHERE rowid=?');
            let vectorCount = 0;
            let reused = 0,
                merged = 0,
                repeats = 0,
                sold = 0;
            const batchParts = [];
            function flushParts() {
                db.exec('BEGIN');
                try {
                    for (const row of batchParts) insertPart.run(...row);
                    db.exec('COMMIT');
                } catch (e) {
                    db.exec('ROLLBACK');
                    throw e;
                }
                batchParts.length = 0;
            }
            for (const { id: sourceId, part, input = part, ...meta } of partition(messages)) {
                const rid = cached.get(input);
                const cachedRow = rid ? cachedVector.get(rid) : null;
                if (cachedRow) {
                    reused++;
                    vectorCount += cachedRow.vector_count;
                }
                if (meta.evidence) {
                    meta.amount = amount(meta.price);
                    merged += meta.evidence.length;
                    repeats += meta.previous.length;
                    if (meta.status === 'sold') sold++;
                }
                batchParts.push([
                    id,
                    sourceId,
                    part,
                    meta.evidence ? JSON.stringify(meta) : null,
                    input === part ? null : input,
                    cachedRow?.vector ?? null,
                    cachedRow?.vector_count ?? 1,
                ]);
                total++;
                if (batchParts.length === 256) {
                    flushParts();
                    await yieldLoop();
                }
            }
            flushParts();
            messages.length = 0;
            cached.clear();
            if (!total) throw badRequest('В выгрузке нет фрагментов');
            update({ stage: 'Строю эмбеддинги', total, done: reused });
            const batch = db.prepare(
                'SELECT rowid,coalesce(input,part) AS part FROM fragment WHERE gen=? AND rowid>? AND vector IS NULL ORDER BY rowid LIMIT 16',
            );
            let cursor = 0;
            while (true) {
                const rows = batch.all(id, cursor);
                if (!rows.length) break;
                const vectors = await embedOffers(rows.map((r) => embeddingInput(r.part)));
                db.exec('BEGIN');
                try {
                    rows.forEach((row, i) => {
                        const group = vectors[i];
                        const blob = Buffer.concat(group.map((v) => Buffer.from(v.buffer)));
                        setVector.run(blob, group.length, row.rowid);
                        vectorCount += group.length;
                    });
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
                offers: partition === offers,
                reused,
                merged,
                repeats,
                sold,
                total,
                vectorCount,
                embeddingVersion: 2,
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
            if (retiredPath) {
                releaseUpload(retiredPath);
                retiredPath = null;
            }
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
    async function retrieve(question, filters = {}, k = 5) {
        if (typeof question !== 'string' || !question.trim() || question.length > 1500)
            throw badRequest('Введите вопрос до 1500 символов');
        if (!active) throw conflict('Индекса пока нет');
        for (const v of [filters.minPrice, filters.maxPrice]) {
            if (v != null && (!Number.isFinite(v) || v < 0)) throw badRequest('Укажите цену в рублях');
        }
        if (filters.minPrice != null && filters.maxPrice != null && filters.minPrice > filters.maxPrice)
            throw badRequest('Минимальная цена больше максимальной');
        if (filters.kind && !['sale', 'buy', 'exchange', 'free'].includes(filters.kind))
            throw badRequest('Неизвестный вид объявления');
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
            'SELECT s.id,s.author,s.date,s.text,f.part,f.meta FROM fragment f JOIN source s ON s.gen=f.gen AND s.id=f.id WHERE f.rowid=?',
        );
        const source = db.prepare('SELECT author,date,text FROM source WHERE gen=? AND id=?');
        return top.map((r) => {
            const { meta, ...hit } = fetchHit.get(r);
            if (!meta) return hit;
            const details = JSON.parse(meta);
            details.evidence = details.evidence.map((e) => ({ ...e, ...source.get(snapshot.id, e.id) }));
            return { ...hit, ...details };
        });
    }
    async function search(question, filters = {}, k = 5) {
        const hits = await retrieve(question, filters, k);
        if (!hits.length) return { answer: 'По этим фильтрам объявлений нет.', sources: [], retrieved: [] };
        const response = await answer(question, hits);
        return { ...response, retrieved: hits.map((h) => h.id) };
    }
    return { start, status, retrieve, search, events, read, write, releaseUpload };
}
