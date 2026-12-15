import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(workerData, { readOnly: true });
const select = db.prepare(
    'SELECT f.rowid AS rid, f.vector, f.vector_count, f.meta, s.day, s.price IS NOT NULL AS priced FROM source s JOIN fragment f ON s.gen=f.gen AND s.id=f.id WHERE s.gen=? ORDER BY f.id,f.rowid',
);
let generation, rows;
parentPort.on('message', ({ id, gen, since, query, filters, k }) => {
    try {
        if (generation !== gen) {
            generation = null;
            rows = [];
            for (const row of select.iterate(gen)) {
                const blob = row.vector;
                if (!blob || row.vector_count < 1 || blob.byteLength !== query.length * row.vector_count * 4)
                    throw Error('Размерность вектора не совпадает с индексом');
                const values = new Float32Array(blob.buffer, blob.byteOffset, blob.byteLength / 4);
                const info = JSON.parse(row.meta);
                rows.push({
                    rid: row.rid,
                    priced: info ? info.amount != null : row.priced,
                    day: row.day,
                    values,
                    dimensions: query.length,
                    amount: info?.amount,
                    status: info?.status,
                    kind: info?.kind,
                    reduced: info?.reduced,
                    negotiable: info?.negotiable,
                });
            }
            generation = gen;
        }
        const top = [];
        for (const {
            rid,
            priced,
            day,
            values,
            dimensions,
            amount,
            status,
            kind,
            reduced,
            negotiable,
        } of rows) {
            if ((filters.price === true && !priced) || (filters.recent === true && day < since)) continue;
            if (filters.hideSold && status === 'sold') continue;
            if (filters.kind && kind !== filters.kind) continue;
            if ((filters.reduced && !reduced) || (filters.negotiable && !negotiable)) continue;
            if (filters.minPrice != null && (amount == null || amount < filters.minPrice)) continue;
            if (filters.maxPrice != null && (amount == null || amount > filters.maxPrice)) continue;
            if (dimensions !== query.length) throw Error('Размерность вектора не совпадает с индексом');
            let score = -Infinity;
            for (let offset = 0; offset < values.length; offset += dimensions) {
                let similarity = 0;
                for (let i = 0; i < dimensions; i++) similarity += query[i] * values[offset + i];
                score = Math.max(score, similarity);
            }
            if (top.length === k && score <= top[k - 1].score) continue;
            let position = top.length;
            while (position > 0 && score > top[position - 1].score) position--;
            top.splice(position, 0, { rid, score });
            if (top.length > k) top.pop();
        }
        parentPort.postMessage({ id, ids: top.map((hit) => hit.rid) });
    } catch (error) {
        parentPort.postMessage({ id, error: error.message });
    }
});
