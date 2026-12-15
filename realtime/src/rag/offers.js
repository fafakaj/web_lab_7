const money =
    /(?<![\p{L}\d+])\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?[ \u00a0\u202f]*(?:(?:тыс\.?\s*)?(?:₽|руб(?:лей|ля|ль)?\.?|р\.?)|к(?=\s*\((?:продан[аоы]?|бронь)\)))(?![\p{L}\d])/giu;
const bullet = /^(?:\d{1,2}[.)](?!\d)|[-•✨🔸🔹▪✅⭐])/u;
const terms =
    /^(?:фото|доставк|торг|стоимост|цен[ау]|состоян|отдам за|размер|покупал|купил|куплен|в магазин|сейчас|теперь|новая цена|от \d|при покупк|в наличии|новый стоит|\d+\s*(?:шт|[xх*=]))/iu;
const referencePrice =
    /(?:доставка|(?:купил[аи]?|куплен[аоы]?|покупал[аи]?) .{0,35}за|в (?:магазине|днс)(?: стоит)?|раньше|было|стоил[аои]?|новый стоит)\s*[:\-]?\s*$/iu;
const normalize = (text) => text.toLowerCase().replace(/\s+/gu, ' ').trim();

// Only the embedding input is flattened. Keep the original text for quotations.
export const embeddingInput = (text) => text.replace(/\s+/g, ' ');

export function amount(price) {
    if (!price) return null;
    const value =
        parseFloat(price.replace(/\s/g, '').replace(',', '.')) * (/тыс|к$/iu.test(price) ? 1000 : 1);
    return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}

function kindOf(text) {
    if (/(?:куплю|купим|покупаю|ищу|бюджет|арендую)(?!\p{L})/iu.test(text)) return 'buy';
    if (/обменяю|меняю на/iu.test(text)) return 'exchange';
    if (/бесплатно|даром|за спасибо/iu.test(text)) return 'free';
    if (/прода[юмё]|продается|продам/iu.test(text)) return 'sale';
    return null;
}

function priceOf(text) {
    const found = [...text.matchAll(money)].filter((m) => {
        const before = text.slice(0, m.index);
        if (
            /(?:размер|обувь|кроссовки|сапоги|ботинки)\s*[:\-]?\s*$/iu.test(before) &&
            /^\d\d\s*р\.?$/iu.test(m[0])
        )
            return false;
        return !referencePrice.test(before);
    });
    return (
        (found.findLast((m) =>
            /(?:теперь|сейчас|новая цена|снизил[аи]? до)\s*[:\-]?\s*$/iu.test(text.slice(0, m.index)),
        ) ?? found[0])?.[0] ?? null
    );
}

function statusOf(text) {
    if (/(?:^|[^\p{L}])(?:не продан[оаы]?|не забрали|сня[лт][аи]? бронь|бронь снята)(?!\p{L})/iu.test(text))
        return 'unknown';
    if (/(?:^|[^\p{L}])(?:продан[аоы]?|забрали|отдал[аи]?|закончились)(?![\p{L}]|\s*\?)/iu.test(text))
        return 'sold';
    if (/(?:^|[^\p{L}])(?:бронь|забронирован[аоы]?)(?![\p{L}]|\s*\?)/iu.test(text)) return 'reserved';
    return null;
}

// Cut only at independent entries. The offsets always refer to the unchanged Telegram text.
function split(text) {
    const lines = [];
    for (const m of text.matchAll(/[^\n]+/gu)) {
        const line = m[0].trim();
        if (!line) continue;
        // A comma inside a description or decimal price is not a product boundary.
        const fields = [...m[0].matchAll(/[^;,]+/gu)];
        if (
            fields.length > 1 &&
            fields.every(
                (f) =>
                    priceOf(f[0]) &&
                    /\p{L}{2}/u.test(f[0].replace(money, '')) &&
                    !terms.test(f[0].trim()) &&
                    !/^(?:за|или|но|только)\s/iu.test(f[0].trim()),
            )
        ) {
            for (const f of fields) lines.push({ pos: m.index + f.index, line: f[0].trim() });
        } else lines.push({ pos: m.index, line });
    }
    const marked = lines.filter((x) => bullet.test(x.line) && !terms.test(x.line.replace(bullet, '').trim()));
    const onlyPrice = (line) =>
        line && priceOf(line) && /^(?:цена|стоимость)?[\s:\-]*$/iu.test(line.replace(money, ''));
    const priceLines = lines.filter(
        ({ line }) => priceOf(line) && (onlyPrice(line) || !terms.test(line.replace(bullet, '').trim())),
    );
    const listed = marked.length >= 2 && marked.every((x) => /^(?:\d+[.)]|[•✨🔸🔹▪✅⭐])/u.test(x.line));
    if (priceLines.length < 2 && !(priceLines.length && listed)) return { header: '', parts: [text.trim()] };
    const candidates = lines.filter(({ line }, i) => {
        const description = line.replace(bullet, '').trim();
        if (
            terms.test(description) ||
            !/\p{L}{2}/u.test(description.replace(money, '')) ||
            /^\d+\s*(?:₽|руб|р\.?)(?!\p{L})/iu.test(description)
        )
            return false;
        const next = lines[i + 1]?.line;
        const separatePrice = onlyPrice(next);
        return (listed && bullet.test(line)) || priceOf(line) || separatePrice;
    });
    if (candidates.length < 2) return { header: '', parts: [text.trim()] };
    const header = text.slice(0, candidates[0].pos).trim();
    const parts = candidates.map(({ pos }, i) =>
        text
            .slice(pos, candidates[i + 1]?.pos)
            .trim()
            .replace(/[,;]$/u, ''),
    );
    return { header, parts };
}

// A label can end next to an emoji. Never leave a lone high surrogate in the embedding input.
const label = (text, limit) => text.slice(0, limit).replace(/[\uD800-\uDBFF]$/u, '');

function newItems(m) {
    const { header, parts } = split(m.text);
    return parts.map((part, i) => {
        const kind = kindOf(part) ?? kindOf(header);
        const price = kind === 'buy' ? null : priceOf(part);
        const siblings = parts
            .filter((_, j) => i !== j)
            .slice(0, 5)
            .map((p) => label(p.split(money)[0].trim(), 48));
        const amounts = new Set(
            [...part.matchAll(money)]
                .filter((x) => !referencePrice.test(part.slice(0, x.index)))
                .map((x) => amount(x[0])),
        );
        return {
            id: m.id,
            part,
            header,
            context: label([header, ...siblings].filter(Boolean).join(' · '), 240),
            multiple: amounts.size > 1,
            price,
            priceId: price ? m.id : null,
            status: statusOf(part) || 'unknown',
            kind: kind || (price ? 'sale' : 'other'),
            negotiable: /торг(?!\p{L})/iu.test(header + ' ' + part) && !/без торга/iu.test(part),
            reduced: false,
            evidence: [],
            previous: [],
        };
    });
}

const updateOnly =
    /^(?:upd\.?|апдейт|цена|теперь|сейчас|новая цена|отдам за|прода[юм]|за|скину до|сни[жз]\p{L}*)?[\s:!.,\-–—]*$/iu;
function attach(items, m, explicit) {
    const text = m.text.trim();
    if (text.length > 200 || text.includes('?') || kindOf(text) === 'buy') return false;
    const price = priceOf(text);
    const status = statusOf(text);
    const detail = /^(?:торг|состояние|самовывоз|размер|память|цвет|в комплекте|\d+\s*гб)(?!\p{L})/iu.test(
        text,
    );
    if (!price && !status && !detail) return false;
    const body = normalize(text.replace(money, '').replace(/продан[оаы]?|бронь|забрали/giu, ''));
    const matches = items.filter((item) =>
        body.split(/[^\p{L}]+/u).some(
            (word) =>
                word.length >= 3 &&
                !terms.test(word) &&
                !/^(?:прода|отдам|ещ[её]|только|для|руб|уже)/u.test(word) &&
                normalize(item.part)
                    .split(/[^\p{L}]+/u)
                    .includes(word),
        ),
    );
    const item = items.length === 1 ? items[0] : matches.length === 1 ? matches[0] : null;
    if (!item || item.kind === 'buy') return false;
    if (price && !updateOnly.test(body) && !(explicit && matches.length === 1)) return false;
    if (
        status &&
        !price &&
        !matches.length &&
        !/^(?:upd|уже|всё|все|апдейт|не|под|снята|снял|сняли|пока|в)?[\s.:!,–—\-]*$/iu.test(body)
    )
        return false;
    if (!explicit && (status || (price && item.price) || (!detail && !price))) return false;
    if (price) {
        if (item.price) item.reduced = amount(price) < amount(item.price);
        item.price = price;
        item.multiple = false;
        item.priceId = m.id;
        if (item.kind === 'other') item.kind = 'sale';
    }
    if (status) item.status = status;
    if (/торг/iu.test(text)) item.negotiable = !/без торга/iu.test(text);
    item.evidence.push({ id: m.id, part: text });
    return true;
}

export function* offers(messages) {
    const roots = new Map(),
        posts = [];
    let last;
    for (const m of messages) {
        const parent = m.reply != null ? roots.get(m.reply) : last;
        const explicit = m.reply != null;
        const dt = Date.parse(m.date) - Date.parse(parent?.date);
        if (
            m.sender &&
            parent?.sender === m.sender &&
            dt >= 0 &&
            (explicit || dt <= 300000) &&
            attach(parent.items, m, explicit)
        ) {
            roots.set(m.id, parent);
            last = parent;
            continue;
        }
        last = { sender: m.sender, date: m.date, items: newItems(m) };
        roots.set(m.id, last);
        posts.push(last);
    }
    // Merge only repeated offers from the same Telegram account, never by display name.
    const seen = new Map();
    for (const post of posts) {
        for (const item of post.items) {
            if (!post.sender || !item.price || item.kind !== 'sale') continue;
            const key = JSON.stringify([
                post.sender,
                normalize(item.header),
                normalize(item.part.replace(money, '#')),
            ]);
            if (normalize(item.part.replace(money, '')).length < 6) continue;
            const previous = seen.get(key);
            if (
                previous &&
                previous.post !== post &&
                previous.item.status !== 'sold' &&
                Date.parse(post.date) - Date.parse(previous.post.date) < 30 * 86400000
            ) {
                const prior = previous.item;
                prior.hidden = true;
                item.previous = [...prior.previous, prior.id];
                item.reduced ||= amount(item.price) < amount(prior.price);
                if (item.reduced && !item.evidence.length)
                    item.evidence.push({ id: prior.id, part: prior.part });
            }
            seen.set(key, { item, post });
        }
    }
    for (const { items } of posts)
        for (const item of items) {
            if (item.hidden) continue;
            const input = [
                item.header,
                item.part,
                ...item.evidence.filter((e) => !item.previous.includes(e.id)).map((e) => e.part),
                items.length > 1 && item.context ? 'В этом же объявлении: ' + item.context : '',
            ]
                .filter(Boolean)
                .join('\n');
            yield { ...item, input };
        }
}
