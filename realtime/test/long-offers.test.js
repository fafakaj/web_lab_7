import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { embeddingInput, offers } from '../src/rag/offers.js';
import { messageOf } from '../src/rag/archive.js';
import { priceCandidates } from '../src/rag/offer-answer.js';

test('Для вектора пробелы, переносы и табуляция сводятся к одному пробелу', () => {
    assert.equal(embeddingInput('Роутер TL-WR720N\n \t500р'), 'Роутер TL-WR720N 500р');
    assert.equal(embeddingInput('12\u202f000 ₽'), '12 000 ₽');
});

const row = (id, text) => ({ id, text, from_id: 'u1', date: '2026-04-04T10:00:00', type: 'message' });
const bike = 'Велосипед с багажником\n' + 'Переключатели исправны. '.repeat(41) + '\nСтоимость 12000 рублей';

test('Одна позиция сохраняет начало и последнюю строку с ценой после 900 символов', () => {
    const items = [...offers([messageOf(row(1, bike))])];
    assert.equal(items.length, 1);
    assert.equal(items[0].part, bike);
    assert.equal(items[0].price, '12000 рублей');
});

test('Одинаковые предложения различаются по указанному московскому дню публикации', () => {
    const hits = ['2024-09-10T21:15:00Z', '2024-10-12T10:11:12Z'].map((date) => ({
        date,
        part: bike,
        context: '',
        evidence: [],
    }));
    assert.deepEqual(priceCandidates('Цена велосипеда в объявлении от 11.09.2024?', hits), [hits[0]]);
    assert.deepEqual(priceCandidates('Цена велосипеда в объявлении от 12.10.2024?', hits), [hits[1]]);
});

test('Несколько векторов дают один результат по лучшему совпадению и полную цитату', async (t) => {
    const accepted = [],
        calls = [];
    let broken = false,
        chatRecords,
        limitChat = false;
    const mock = createServer(async (req, res) => {
        const buffers = [];
        for await (const chunk of req) buffers.push(chunk);
        const body = JSON.parse(Buffer.concat(buffers));
        if (req.url === '/api/chat') {
            chatRecords = JSON.parse(body.messages[1].content).records;
            if (limitChat && (chatRecords.length > 1 || body.options.num_ctx < 8192))
                return res
                    .writeHead(400)
                    .end(
                        '{"error":"request (5001 tokens) exceeds the available context size (4096 tokens), try increasing it"}',
                    );
            return res.end(JSON.stringify({ message: { content: '{"choice":1}' } }));
        }
        calls.push(body);
        if (broken) return res.writeHead(500).end('unavailable');
        if (body.input.some((s) => s.length > 650))
            return res.writeHead(400).end('{"error":"the input length exceeds the context length"}');
        const embeddings = body.input.map((s) => {
            if (s.startsWith('Instruct:')) {
                if (s.includes('отрицательные')) return [-1, -1];
                if (s.includes('размерность')) return [1, 0, 0, 0];
                return s.includes('багажник') ? [0, 1] : [1, 0];
            }
            accepted.push(s);
            return s.includes('12000') ? [1, 0] : s.includes('багажник') ? [0, 1] : [0.6, 0.8];
        });
        res.end(JSON.stringify({ embeddings }));
    });
    mock.listen(0, '127.0.0.1');
    await once(mock, 'listening');
    t.after(() => mock.close());
    process.env.OLLAMA_URL = 'http://127.0.0.1:' + mock.address().port;
    const { openArchive } = await import('../src/rag/store.js');
    const dir = await mkdtemp(join(tmpdir(), 'long-offer-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const path = join(dir, 'input.json');
    const store = openArchive(dir);
    async function build(messages) {
        await writeFile(path, JSON.stringify({ name: 'ВЯЗЬМА БАРАХОЛКА', messages }));
        store.start({ path, name: 'input.json' });
        while (['queued', 'running'].includes(store.status(true).phase)) await once(store.events, 'change');
        return store.status(true);
    }
    const messages = [row(1, bike), row(2, 'Самокат 8000 рублей')];
    const { active, job } = await build(messages);
    assert.equal(job.status, 'done', job.error);
    assert.equal(active.total, 2);
    assert.equal(active.vectorCount, 3);
    assert.equal(accepted.length, 3);
    assert.equal(
        accepted
            .filter((s) => !s.includes('Самокат'))
            .join(' ')
            .replace(/\s+/g, ' '),
        bike.replace(/\s+/g, ' '),
    );
    for (const q of ['багажник', 'цена']) {
        const hits = await store.retrieve(q, { price: true });
        assert.deepEqual(
            hits.map((h) => h.id),
            [1, 2],
        );
        assert.equal(hits[0].part, bike);
    }
    await assert.rejects(store.retrieve('размерность'), /Размерность/);
    assert.deepEqual(
        (await store.retrieve('отрицательные')).map((h) => h.id),
        [1, 2],
    );
    const answer = await store.search('Цена велосипеда?', { minPrice: 12000 });
    assert.equal(answer.sources[0].quote, bike);
    assert.equal(chatRecords[0].товар, bike);
    limitChat = true;
    const withOverflow = await store.search('Цена?');
    assert.equal(chatRecords.length, 1);
    assert.equal(withOverflow.sources[0].quote, bike);
    assert.equal(chatRecords[0].товар, bike);
    assert.ok(calls.every((c) => c.truncate === false));
    const rebuilt = await build(messages);
    assert.equal(rebuilt.active.reused, 2);
    assert.equal(rebuilt.active.vectorCount, 3);
    assert.equal((await store.retrieve('цена'))[0].part, bike);
    const before = calls.length;
    broken = true;
    const failed = await build([row(3, 'Новый товар 500 рублей')]);
    assert.equal(failed.phase, 'failed');
    assert.equal(failed.active.id, rebuilt.active.id);
    assert.equal(calls.length, before + 1);
});
