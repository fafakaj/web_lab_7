// Usage: node eval/compare.js [--ragas | --ablation] export.json output-directory [read-only-cache.sqlite]
import { backup, DatabaseSync } from 'node:sqlite';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { chunks } from './legacy.js';
import { offers } from '../src/rag/offers.js';
import { openArchive } from '../src/rag/store.js';
import { chatModel } from '../src/rag/models.js';
import { evaluate } from './check.js';
import { cases, cases700 } from './cases.js';

const paired = process.argv.includes('--ragas');
const ablation = process.argv.includes('--ablation');
if (paired && ablation) throw Error('Выберите один режим сравнения');
const [path, destination, cacheFile] = process.argv.slice(2)
    .filter(arg => arg !== '--ragas' && arg !== '--ablation');
const tests = paired || ablation ? cases700 : cases;
if (!path || !destination) throw Error('Укажите экспорт Telegram и каталог результатов вне репозитория');
const dir = mkdtempSync(join(tmpdir(), 'lab7-compare-'));
mkdirSync(destination, { mode: 0o700, recursive: true });
const save = (name, data) =>
    writeFileSync(join(destination, name + '.json'), JSON.stringify(data, null, 2), { mode: 0o600 });
const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
const responseCache = new Map();

function* fixed(messages, limit = 900) {
    for (const { id, text } of messages) for (const part of chunks(text, limit)) yield { id, part };
}
function* whole(messages) {
    for (const { id, text } of messages) yield { id, part: text.trim() };
}
// Preserve the previous behaviour only for the paired comparison.
function* cappedOffers(messages, limit = 900) {
    for (const item of offers(messages)) {
        for (const part of chunks(item.part, limit)) {
            const price = item.priceId === item.id && !part.includes(item.price) ? null : item.price;
            const start = item.header ? item.header.length + 1 : 0;
            const input = item.input.slice(0, start) + part + item.input.slice(start + item.part.length);
            yield { ...item, part, price, input };
        }
    }
}
function summary(rows) {
    const n = rows.length;
    return {
        n,
        top1: rows.filter((r) => r.rank === 1).length,
        hit5: rows.filter((r) => r.rank > 0).length,
        mrr5: +(rows.reduce((sum, r) => sum + (r.rank ? 1 / r.rank : 0), 0) / n).toFixed(3),
        evidence5: rows.filter((r) => r.present).length,
        coverage5: rows.filter((r) => r.covered).length,
        correct: rows.filter((r) => r.correct).length,
        unfilteredHit5: rows.filter((r) => r.unfilteredRank).length,
        unfilteredEvidence5: rows.filter((r) => r.unfilteredEvidence).length,
        unfilteredMRR5: +(
            rows.reduce((s, r) => s + (r.unfilteredRank ? 1 / r.unfilteredRank : 0), 0) / n
        ).toFixed(3),
        duplicates: rows.reduce((sum, r) => sum + r.duplicates, 0),
        medianMs: rows.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(n / 2)],
    };
}
try {
    if (cacheFile) {
        const previous = new DatabaseSync(cacheFile, { readOnly: true });
        await backup(previous, join(dir, 'archive.sqlite'));
        previous.close();
    }
    const report = { hash, chatModel, k: 5, filters: { price: true }, strategies: {} };
    const variants = paired || ablation ? [
        ['offers', undefined],
        ablation ? ['capped700', messages => cappedOffers(messages, 700)]
            : ['fixed700', messages => fixed(messages, 700)],
    ] : [
        ['fixed', fixed],
        ['whole', whole],
        ['capped', cappedOffers],
        ['offers', undefined],
    ];
    for (const [name, partition] of variants) {
        const store = openArchive(dir, partition);
        const start = performance.now();
        store.start({ path, name: 'result.json' });
        while (['queued', 'running'].includes(store.status(true).phase)) await once(store.events, 'change');
        const { active, job } = store.status(true);
        if (job.status !== 'done') throw Error(job.error);
        const buildMs = Math.round(performance.now() - start);
        const db = new DatabaseSync(join(dir, 'archive.sqlite'), { readOnly: true });
        const query = db.prepare('SELECT text FROM source WHERE gen=? AND id=?');
        for (const test of tests) {
            if (
                !test.pairs.some(
                    ([id, update]) =>
                        query.get(active.id, id)?.text.toLowerCase().includes(test.keyword) &&
                        query.get(active.id, update)?.text.replace(/\s+/g, '').includes(String(test.price)),
                )
            )
                throw Error('Нет эталона в выгрузке для вопроса ' + test.question);
        }
        db.close();
        const rows = await evaluate(store, responseCache, tests, paired);
        save(name, rows);
        const groups = Object.fromEntries(
            [...new Set(rows.map((r) => r.group))].map((group) => [
                group,
                summary(rows.filter((r) => r.group === group)),
            ]),
        );
        report.strategies[name] = { active, buildMs, ...summary(rows), groups };
        console.log(name, summary(rows));
        save('summary', report);
    }
} finally {
    rmSync(dir, { recursive: true, force: true });
}
