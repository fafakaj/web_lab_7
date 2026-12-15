import test from 'node:test';
import assert from 'node:assert/strict';
import { groundAnswer } from '../src/rag/models.js';
import { priceCandidates } from '../src/rag/offer-answer.js';
import { score } from '../eval/check.js';

test('Оцениваем отдельно цену внутри одной позиции и на другом конце выдачи', () => {
    const gold = { pairs: [[7, 7]], keyword: 'насос', price: 300 };
    const hits = [
        { id: 7, part: 'Насос' },
        { id: 7, part: '300 руб' },
    ];
    const metrics = score(gold, hits, { sources: [], answer: '' });
    assert.equal(metrics.rank, 1);
    assert.equal(metrics.present, false);
    assert.equal(metrics.covered, true);
    assert.equal(metrics.correct, false);
});
const text = 'Лампа 500₽\nСтул 300₽';
const src = (id, part) => ({ id, part, text: part, author: 'А', date: '2025-03-03' });
test('Оценка понимает тысячи и дробные суммы и не засчитывает хвост цены', () => {
    const gold = { pairs: [[7, 7]], keyword: 'стол', price: 10500 };
    const hit = src(7, 'Стол 10\u202f500 ₽');
    const sources = [{ id: 7, quote: hit.part }];
    assert.ok(score(gold, [hit], { answer: '10,5 тыс. ₽', sources }).correct);
    assert.ok(!score(gold, [hit], { answer: '10,5 ₽', sources }).correct);
    assert.deepEqual(score(gold, [hit], { answer: '10,5 ₽', sources }).amounts, [10.5]);
});
const [lamp, chair] = text.split('\n').map((part, i) => ({
    ...src(71, part),
    text,
    price: i ? '300₽' : '400₽',
    priceId: i ? 71 : 73,
    status: 'unknown',
    evidence: i ? [] : [src(73, 'Теперь 400₽')],
}));
const both = [lamp, chair];
test('Вопрос о торге требует ответа о недостающих данных', () => {
    const data = { sources: [{ id: 2 }], missing: 'возможность торга' };
    const result = groundAnswer('Сколько стоит стул и возможен ли торг?', both, data);
    assert.equal(result.missing, data.missing);
});
test('Код модели из заголовка относится к позициям под ним', () => {
    const hit = { ...chair, header: 'Стулья XYZ-987', context: 'Стулья XYZ-987 · Красный' };
    assert.deepEqual(priceCandidates('Сколько стоит стул XYZ-987?', [hit]), [hit]);
});
const ask = (sources, question = 'Цена?') => groundAnswer(question, both, { sources });
test('В ответе обновлённая цена и две дословных цитаты', () => {
    const result = ask([{ id: 1 }]);
    assert.match(result.answer, /400₽/);
    assert.doesNotMatch(result.answer, /500₽/);
    assert.deepEqual(
        result.sources.map((s) => [s.id, s.quote]),
        [
            [71, lamp.part],
            [73, 'Теперь 400₽'],
        ],
    );
});
test('Разные позиции в одном сообщении и недоверенный ввод', () => {
    assert.equal(ask([{ id: 2 }]).sources[0].quote, chair.part);
    assert.equal(ask([{ id: 1 }, { id: 2 }], 'Что продают?').sources.length, 3);
    assert.deepEqual(ask([{ id: 71 }, { id: 1, quote: 'Стул' }]).sources, []);
});
test('Упоминание соседнего товара и чужой модели не подтверждает цену', () => {
    const h = { ...lamp, context: 'Табурет' };
    assert.deepEqual(priceCandidates('Цена табурета?', [h]), []);
    assert.deepEqual(priceCandidates('Сколько стоит лампа LED-987?', [h]), []);
    assert.deepEqual(priceCandidates('Цена лампы «Ромашка»?', [h]), []);
});
test('Проверка различает два товара по одной цене, старую цену и поддельную цитату', () => {
    const gold = { pairs: [[71, 73]], keyword: 'лампа', price: 400 };
    assert.equal(score(gold, both, ask([{ id: 1 }])).correct, true);
    assert.equal(score(gold, both, ask([{ id: 2 }])).correct, false);
    assert.equal(score(gold, [{ ...lamp, evidence: [] }], { sources: [], answer: '' }).present, false);
    const forged = ask([{ id: 1 }]);
    forged.sources[0].quote = 'Лампа зелёная';
    assert.equal(score(gold, both, forged).correct, false);
    assert.equal(
        score({ pairs: [[71, 71]], keyword: 'лампа', price: 300 }, both, ask([{ id: 2 }])).correct,
        false,
    );
});
test('Несколько цен в одной позиции оставляем вместе с условиями', () => {
    const part = 'По 50₽ за штуку. Оптом 200₽ за все';
    const hit = { ...src(20, part), price: '50₽', priceId: 20, evidence: [], multiple: true };
    const answer = groundAnswer('Сколько стоит всё оптом?', [hit], { sources: [{ id: 1 }] });
    assert.equal(answer.answer, part);
});
