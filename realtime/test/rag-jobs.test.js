import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Одна задача на двойной пуск, прежний индекс доступен при неудачной пересборке', async (t) => {
    const model = createServer(async (req, res) => {
        const buffers = [];
        for await (const b of req) buffers.push(b);
        const body = JSON.parse(Buffer.concat(buffers));
        const payload =
            req.url === '/api/embed'
                ? { embeddings: body.input.map(() => [0.8, 0.6]) }
                : {
                      message: {
                          content: JSON.stringify({sources: [{id:1, quote:'12 ₽'}], missing:''}),
                      },
                  };
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
    });
    model.listen(0, '127.0.0.1');
    await once(model, 'listening');
    process.env.OLLAMA_URL = 'http://127.0.0.1:' + model.address().port;
    t.after(() => model.close());
    const { openArchive } = await import('../src/rag/store.js');
    const dir = await mkdtemp(join(tmpdir(), 'rag-jobs-'));
    t.after(() => rm(dir, {recursive:true, force:true}));
    const store = openArchive(dir);
    const upload = {name: 'input.json', path: join(dir, 'input.json')};
    await writeFile(upload.path, JSON.stringify({
        name: 'ВЯЗЬМА БАРАХОЛКА',
        messages: [{id:1, type:'message', date:'2026-01-02T00:00:00', text:'Цена 12 ₽'}],
    }));
    const wait = async () => {
        while (['running', 'queued'].includes(store.status(true).phase)) await once(store.events, 'change');
    };
    const first = store.start(upload).id;
    assert.equal(store.start(upload).id, first);
    await wait();
    assert.equal(store.status(false).active.id, first);
    assert.equal(store.status(false).job, undefined);
    await writeFile(join(dir, 'empty.json'), JSON.stringify({ name: 'ВЯЗЬМА БАРАХОЛКА', messages: [] }));
    store.start({ name: 'empty', path: join(dir, 'empty.json') });
    await wait();
    assert.equal(store.status(true).phase, 'failed');
    assert.equal(store.status(false).active.id, first);
    const result = await store.search('Какая цена?', { price: true, recent: true });
    assert.deepEqual(result.retrieved, [1]);
    assert.deepEqual(
        result.sources.map((s) => s.id),
        [1],
    );
    store.start(upload);
    await wait();
    assert.equal(store.status(false).active.total, 1);
    assert.notEqual(store.status(false).active.id, first);

    const small = join(dir, 'no-price.json');
    await writeFile(small, JSON.stringify({
        name: 'ВЯЗЬМА БАРАХОЛКА',
        messages: [{id:201, type:'message', date:'2026-10-12T10:00:00', text:'Есть самокат. Цена в личку.'},
                   {id:202, type:'service', date:'2026-11-18T10:00:00'}],
    }));
    store.start({name:'no-price', path:small});
    await wait();
    assert.equal(store.status(true).active.last, '2026-11-18');
    for (const filters of [{price:true},{recent:true},{price:true,recent:true}]) {
        const empty = await store.search('Есть самокат?', filters);
        assert.equal(empty.answer, 'По этим фильтрам объявлений нет.');
        assert.deepEqual(empty.retrieved, []);
    }
    const invalidCitation = await store.search('Есть самокат?', {});
    assert.deepEqual(invalidCitation.retrieved, [201]);
    assert.deepEqual(invalidCitation.sources, []);

});
