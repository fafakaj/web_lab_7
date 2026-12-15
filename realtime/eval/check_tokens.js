// Read-only measurement of actual Ollama embedding inputs on the active archive.
import { DatabaseSync } from 'node:sqlite';
import { chunks } from './legacy.js';
import { embeddingInput } from '../src/rag/offers.js';

const path = process.argv[2];
if (!path) throw Error('Укажите путь к archive.sqlite');
const db = new DatabaseSync(path, { readOnly: true });
const active = JSON.parse(db.prepare("SELECT json FROM state WHERE key='active'").get().json);
if (!active.offers) throw Error('Для измерения нужен индекс товарных позиций');
const url = process.env.OLLAMA_URL || 'http://127.0.0.1:11437';
async function count(input) {
    const response = await fetch(url + '/api/embed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: active.model, input: [input], truncate: false, options: { num_ctx: 2048 } }),
    });
    if (!response.ok) throw Error('Ollama /api/embed HTTP ' + response.status);
    const { prompt_eval_count: tokens } = await response.json();
    if (!Number.isInteger(tokens) || tokens < 1) throw Error('Ollama не вернула число токенов');
    return tokens;
}

const long = [];
let positions = 0, vectors = 0, priced = 0, separated = 0;
const query = db.prepare('SELECT id,part,input,meta,vector_count FROM fragment WHERE gen=?');
for (const row of query.iterate(active.id)) {
    positions++;
    vectors += row.vector_count;
    if (row.part.length <= 700) continue;
    const { priceId, price } = JSON.parse(row.meta);
    if (price && priceId === row.id) {
        priced++;
        if (!chunks(row.part, 700).next().value.includes(price)) separated++;
    }
    long.push({ id: row.id, length: row.part.length, input: row.input ?? row.part });
}
db.close();

const samples = [];
for (const input of ['чайник', 'Чайник 300 ₽', '12 000 ₽', 'Я'.repeat(20), 'X'.repeat(20)]) {
    samples.push({ input, length: input.length, tokens: await count(input) });
}
const measured = [];
for (const { id, length, input } of long) {
    const prepared = embeddingInput(input);
    const tokens = await count(prepared);
    measured.push({
        id, length, inputLength: prepared.length, tokens,
        rawTokens: prepared === input ? tokens : await count(input),
    });
}
measured.sort((a, b) => a.tokens - b.tokens);
console.log(JSON.stringify({
    model: active.model, positions, vectors, over700: long.length, priced, separated,
    min: measured[0], max: measured.at(-1), bicycle: measured.find(x => x.id === 32060), samples,
}, null, 2));
