import { cases } from './cases.js';
import { answer } from '../src/rag/models.js';
import { amount } from '../src/rag/offers.js';
import { createHash } from 'node:crypto';

function prices(text) {
    return [
        ...text.matchAll(/(?<!\d)\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?\s*(?:тыс\.?\s*)?(?:₽|руб(?:лей|ля|ль)?|р\.?)(?!\p{L})/giu),
    ].map((m) => amount(m[0]));
}
export function score(test, hits, response) {
    const { pairs, keyword, price } = test;
    const product = (text) => text.toLowerCase().includes(keyword);
    const relevant = hits.findIndex((h) => pairs.some(([id]) => h.id === id && product(h.part)));
    const allParts = hits.flatMap((h) => [h, ...(h.evidence || [])]);
    const covered = pairs.some(
        ([id, update]) =>
            allParts.some((e) => e.id === id && product(e.part)) &&
            allParts.some((e) => e.id === update && prices(e.part).includes(price)),
    );
    const present = pairs.some(([id, update]) =>
        hits.some(
            (h) =>
                h.id === id &&
                product(h.part) &&
                [h, ...(h.evidence || [])].some((e) => e.id === update && prices(e.part).includes(price)),
        ),
    );
    const verified = response.sources.every((s) =>
        hits.some((h) =>
            [h, ...(h.evidence || [])].some(
                (e) => e.id === s.id && e.part.includes(s.quote) && e.text.includes(s.quote),
            ),
        ),
    );
    const full =
        verified &&
        pairs.some(
            ([id, update]) =>
                response.sources.some((s) => s.id === id && product(s.quote)) &&
                response.sources.some(
                    (s) =>
                        s.id === update &&
                        prices(s.quote).includes(price) &&
                        (id !== update || product(s.quote)),
                ),
        );
    const amounts = prices(response.answer);
    const correct =
        full &&
        amounts.length > 0 &&
        amounts.every((p) => p === price) &&
        response.sources.every((s) =>
            pairs.some(
                (pair) =>
                    pair.includes(s.id) ||
                    hits.some((h) => h.id === pair[0] && h.evidence?.some((e) => e.id === s.id)),
            ),
        );
    return { rank: relevant + 1, correct, full, present, covered, amounts };
}

export async function evaluate(store, cache = new Map(), tests = cases, includeContexts = false) {
    const rows = [];
    for (const test of tests) {
        const start = performance.now();
        const hits = await store.retrieve(test.question, { price: true });
        const ms = Math.round(performance.now() - start);
        const all = await store.retrieve(test.question);
        const raw = score(test, all, { answer: '', sources: [] });
        // Reuse a deterministic answer only for identical input, including fragment boundaries.
        const key = createHash('sha256')
            .update(JSON.stringify([test.question, hits]))
            .digest('hex');
        const response =
            cache.get(key) ?? (hits.length ? await answer(test.question, hits) : { answer: '', sources: [] });
        cache.set(key, response);
        const metrics = score(test, hits, response);
        rows.push({
            ...test,
            ...metrics,
            ms,
            unfilteredRank: raw.rank,
            unfilteredEvidence: raw.present,
            top: hits.map((h) => h.id),
            ...(includeContexts ? {
                contexts: hits.map(h => [h, ...(h.evidence || [])].map(e => e.part).join('\n')),
                contextIds: hits.map(h => [h, ...(h.evidence || [])].map(e => e.id)),
            } : {}),
            answer: response.answer,
            missing: response.missing,
            duplicates:
                hits.length - new Set(hits.map((h) => h.part.toLowerCase().replace(/\s+/g, ' ').trim())).size,
            sources: response.sources.map(({ id, quote }) => ({ id, quote })),
        });
        console.log(rows.length, metrics.rank, metrics.correct, hits[0]?.id);
    }
    return rows;
}
