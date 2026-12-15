import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { messageOf } from '../src/rag/archive.js';
import { offers } from '../src/rag/offers.js';

const raw = (id, text, from_id = 'user1', reply_to_message_id) => ({
    type: 'message',
    id,
    text,
    from_id,
    from: 'Саша',
    reply_to_message_id,
    date: '2025-03-01T10:00:' + String(id).padStart(2, '0'),
});
const parse = (...rows) => [...offers(rows.map((r) => messageOf(r)))];
const list = raw(1, 'Продам:\n✨ Чайник — 300₽\n✨ Микроволновка — 2000₽');

test('Узкий неразрывный пробел разделяет разряды цены', () => {
    const row = raw(1, 'Телефон 12\u202f000\u202f₽');
    assert.equal(messageOf(row).price, '12\u202f000\u202f₽');
    assert.equal(parse(row)[0].price, '12\u202f000\u202f₽');
});

test('Граница подписи соседнего товара не разрывает эмодзи', () => {
    const items = parse(raw(1, 'А'.repeat(47) + '😀 500₽\nСтол 100₽'));
    assert.equal(items.length, 2);
    assert.ok(items[1].input.isWellFormed());
});

test('Разделяем товары, сохраняем исходный ID и точный текст позиции', () => {
    const items = parse(list);
    assert.equal(items.length, 2);
    for (const [label, price] of [
        ['Чайник', '300₽'],
        ['Микроволновка', '2000₽'],
    ]) {
        const item = items.find((x) => x.part.includes(label));
        assert.equal(item.id, 1);
        assert.ok(list.text.includes(item.part));
        assert.equal(item.price, price);
        assert.equal(item.priceId, 1);
        assert.deepEqual(item.evidence, []);
    }
    const sale = parse(raw(2, 'Фен стоил 2000₽, теперь 499₽'));
    assert.equal(sale.length, 1);
    assert.equal(sale[0].price, '499₽');
});

test('Только сам автор может менять цену и статус, даже при совпадении имён', () => {
    const root = raw(1, 'Продам чайник за 900₽');
    const reply = raw(2, 'Новая цена 600₽', 'user1', 1);
    const other = raw(3, 'Продано', 'user2', 1);
    const get = (...more) => parse(root, reply, other, ...more).find((x) => x.id === 1);
    const item = get();
    assert.equal(item.priceId, 2);
    assert.equal(item.price, '600₽');
    assert.equal(item.status, 'unknown');
    assert.deepEqual(
        item.evidence.map((x) => x.id),
        [2],
    );
    const hold = raw(4, 'Бронь', 'user1', 1);
    assert.equal(get(hold).status, 'reserved');
    const sold = get(hold, raw(5, 'Продано', 'user1', 1));
    assert.equal(sold.status, 'sold');
    assert.ok(sold.evidence.some((x) => x.id === 5 && x.part === 'Продано'));
});

test('Короткая цена продолжает предложение, новый товар и чужой повтор независимы', () => {
    const first = raw(1, 'Роутер TL-WR720N');
    const second = raw(3, 'Продам новый фен 850₽');
    const rows = parse(first, raw(2, '500₽'), second, raw(4, second.text), raw(5, second.text, 'user2'));
    assert.equal(rows.length, 3);
    assert.equal(rows.find((x) => x.id === 1).priceId, 2);
    assert.ok(rows.some((x) => x.id === 5));
    assert.equal(parse(first, raw(2, '500₽', 'user2')).find((x) => x.id === 1).price, null);
});

test('Комплект, тарифы, доставка, размер и статус не создают ложных предложений', () => {
    const one = (text) => parse(raw(1, text));
    assert.equal(one('Сок 90 ₽\n2шт * 85 ₽ = 170 ₽\n3шт * 80 ₽ = 240 ₽').length, 1);
    assert.equal(one('Ботинки 37р.\nЦена договорная')[0].price, null);
    assert.equal(one('Носки 50 руб\nШарф 120 руб\nДоставка до комнаты 30 руб').length, 2);
    assert.deepEqual(
        one('Печь 2к (продано)\nУдлинитель 250 руб (бронь)\nЧайник 100 руб').map((x) => x.status),
        ['sold', 'reserved', 'unknown'],
    );
    assert.equal(one('Чайник 500₽, не продано')[0].status, 'unknown');
    assert.equal(one('Продам мышь 5000₽ в магазине стоит 9000₽')[0].price, '5000₽');
});

test('Отдельные строки цены, товары без цены, характеристики и стоимость покупки', () => {
    const split = (text) => parse(raw(1, text));
    assert.deepEqual(
        split('Чайник\nЦена 300₽\nФен\nЦена 800₽').map((x) => x.price),
        ['300₽', '800₽'],
    );
    assert.deepEqual(
        split('Продам:\n• Чайник — 300₽\n• Пылесос — цену предлагайте').map((x) => x.price),
        ['300₽', null],
    );
    assert.equal(split('Ноутбук 45000 ₽\n- корпус: карбон\n- экран: 15 дюймов').length, 1);
    const item = split('Фильтр продам 300₽\nКупил за 329₽ сегодня\nUpd: продано');
    assert.equal(item.length, 1);
    assert.equal(item[0].status, 'sold');
    assert.equal(item[0].price, '300₽');
});
test('Прямой ответ про другой товар не меняет статус и цену', () => {
    const kettle = raw(1, 'Продам чайник за 900₽');
    assert.equal(parse(kettle, raw(2, 'Продам фен за 500₽', 'user1', 1))[0].price, '900₽');
    assert.equal(parse(kettle, raw(2, 'Фен продан', 'user1', 1))[0].status, 'unknown');
    const rows = parse(raw(1, 'Чайник 300₽\nФен 500₽'), raw(2, 'Фен продан', 'user1', 1));
    assert.deepEqual(
        rows.map((x) => x.status),
        ['unknown', 'sold'],
    );
});

test('Повтор со сниженной ценой и разные авторы с одинаковым именем', () => {
    const first = raw(1, 'Продам новый планшет 1000₽');
    const latest = raw(2, 'Продам новый планшет 800₽');
    const rows = parse(first, latest, raw(3, latest.text, 'user2'));
    assert.deepEqual(
        rows.map((x) => x.id),
        [2, 3],
    );
    assert.equal(rows[0].reduced, true);
    assert.deepEqual(rows[0].previous, [1]);
    assert.equal(rows[0].evidence[0].id, 1);
    assert.equal(rows[1].reduced, false);
    assert.equal(parse({ ...first, from_id: null }, { ...latest, from_id: null }).length, 2);
});

test('Возобновление цепочки по ID, ограничение времени и раздельный бюджет покупателя', () => {
    const start = raw(1, 'Кофеварка 1500 руб');
    const update = raw(2, 'Отдам за 1000 руб', 'user1', 1);
    const final = raw(3, '800 руб', 'user1', 2);
    const [item] = parse(start, update, final);
    assert.equal(item.price, '800 руб');
    assert.equal(item.priceId, 3);
    assert.deepEqual(
        item.evidence.map((e) => e.id),
        [2, 3],
    );
    const delayed = { ...raw(2, '800 руб'), date: '2025-03-01T10:06:00' };
    assert.equal(parse(raw(1, 'Кофеварка'), delayed).length, 2);
    assert.equal(parse(raw(1, 'Куплю кофеварку за 800 руб'))[0].price, null);
});

test(
    'Индекс фильтрует конкретную позицию, скрывает проданное и учитывает московскую дату',
    { timeout: 10000 },
    async (t) => {
        const model = createServer(async (req, res) => {
            const body = [];
            for await (const part of req) body.push(part);
            const { input } = JSON.parse(Buffer.concat(body));
            res.end(JSON.stringify({ embeddings: input.map(() => [1, 0]) }));
        });
        model.listen(0, '127.0.0.1');
        await once(model, 'listening');
        const old = process.env.OLLAMA_URL;
        process.env.OLLAMA_URL = 'http://127.0.0.1:' + model.address().port;
        t.after(() => {
            model.close();
            if (old === undefined) delete process.env.OLLAMA_URL;
            else process.env.OLLAMA_URL = old;
        });
        const { openArchive } = await import('../src/rag/store.js');
        const dir = await mkdtemp(join(tmpdir(), 'rag-offers-'));
        t.after(() => rm(dir, { recursive: true, force: true }));
        const path = join(dir, 'input.json');
        const messages = [
            { ...raw(2, 'Продам старый стол 500₽'), date: '2025-02-28T20:59:59Z' },
            { ...list, date: '2025-02-28T21:00:00Z' },
            raw(3, 'Продам лампу 700₽'),
            raw(4, 'Продано', 'user1', 3),
            { ...raw(5, 'Продам стул, цена в личку'), date: '2025-03-30T12:00:00' },
        ];
        await writeFile(path, JSON.stringify({ name: 'ВЯЗЬМА БАРАХОЛКА', messages }));
        const store = openArchive(dir);
        store.start({ path, name: 'input.json' });
        while (['queued', 'running'].includes(store.status(true).phase)) await once(store.events, 'change');
        const { active, job } = store.status(true);
        assert.equal(job.status, 'done', job.error);
        assert.equal(active.since, '2025-03-01');
        const find = (filters) => store.retrieve('Что продаётся?', filters);
        const recent = await find({ price: true, recent: true, hideSold: true });
        assert.deepEqual(
            recent.map((x) => x.id),
            [1, 1],
        );
        const exact = await find({ minPrice: 2000, maxPrice: 2000 });
        assert.equal(exact.length, 1);
        assert.match(exact[0].part, /Микроволновка/);
        assert.doesNotMatch(exact[0].part, /Чайник/);
        const sold = await find({ minPrice: 700, maxPrice: 700 });
        assert.equal(sold[0].status, 'sold');
        assert.equal(sold[0].evidence[0].id, 4);
        assert.equal((await find({ price: true, hideSold: true })).length, 3);
        await assert.rejects(find({ minPrice: 800, maxPrice: 600 }), /Минимальная/);
        await assert.rejects(find({ minPrice: -1 }), /рублях/);
        await assert.rejects(find({ kind: 'random' }), /вид объявления/);
        store.start({ path, name: 'input.json' });
        while (['queued', 'running'].includes(store.status(true).phase)) await once(store.events, 'change');
        assert.equal(store.status(false).active.reused, active.total);
    },
);
