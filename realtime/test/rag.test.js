import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveWindow, messageOf } from '../src/rag/archive.js';
import { chunks } from '../eval/legacy.js';
test('Фильтры отсеивают бюджет покупателя и учитывают оба края московского календарного периода', async () => {
    const since = archiveWindow('2026-11-10');
    assert.equal(since, '2026-10-12');
    const parse = (day, text) => messageOf({type:'message', id:1, date:day+'T12:00:00', text});
    const rows = [
        parse('2026-10-11', 'Цена 40 ₽'),
        parse('2026-10-12', 'Куплю, бюджет 40 ₽'),
        parse('2026-11-10', ['Цена ', {type:'bold', text:'50 ₽'}]),
    ];
    assert.equal(rows[2].text, 'Цена 50 ₽');
    for (const [price, recent, expected] of [
        [false, false, 3], [true, false, 2], [false, true, 2], [true, true, 1],
    ]) {
        assert.equal(rows.filter(row => (!price || row.price) && (!recent || row.day >= since)).length, expected);
    }
    const text = 'Продаю кресло. '.repeat(140);
    assert.ok([...chunks(text)].every((part) => part.length <= 900 && text.includes(part)));
});
test('Цитата берётся из оригинала, а цена относится к указанному товару', async () => {
    const { groundAnswer } = await import('../src/rag/models.js');
    const text = '#продам принтер 900₽\nФильтр-кувшин 300₽';
    const hits = [{id:1, text, part:text}];
    const data = {sources:[{id:1, quote:text.toUpperCase()}]};
    const result = groundAnswer('Сколько стоит фильтр-кувшин из объявления с принтером?', hits, data);
    assert.equal(result.sources[0].quote, 'Фильтр-кувшин 300₽');
    assert.match(result.answer, /300₽/);
    assert.equal(groundAnswer('Сколько стоит?', hits, data).answer, text);
    assert.deepEqual(groundAnswer('Цена?', hits, {sources:[{id:1, quote:'500₽'}]}).sources, []);
});
