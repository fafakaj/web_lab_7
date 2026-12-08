import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(workerData, { readOnly: true });
const select = db.prepare(
    'SELECT f.rowid AS rid, f.vector, s.day, s.price IS NOT NULL AS priced FROM source s JOIN fragment f ON s.gen=f.gen AND s.id=f.id WHERE s.gen=? ORDER BY f.id,f.rowid',
);
let generation, rows;
parentPort.on('message', ({ id, gen, since, query, filters, k }) => {
    try {
        if (generation !== gen) {
            generation = null;
            rows = [];
            for (const row of select.iterate(gen)) {
                const blob = row.vector;
                if (!blob || blob.byteLength !== query.length * 4)
                    throw Error('Размерность вектора не совпадает с индексом');
                const values = new Float32Array(blob.buffer, blob.byteOffset, blob.byteLength / 4);
                rows.push({ rid: row.rid, priced: row.priced, day: row.day, values });
            }
            generation = gen;
        }
        const top = [];
        for (const { rid, priced, day, values } of rows) {
            if ((filters.price === true && !priced) || (filters.recent === true && day < since)) continue;
            if (values.length !== query.length) throw Error('Размерность вектора не совпадает с индексом');
            let score = 0;
            for (let i = 0; i < query.length; i++) score += query[i] * values[i];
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
