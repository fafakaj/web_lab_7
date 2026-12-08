import fs from 'node:fs';
import { compose } from 'node:stream';
import parser from 'stream-json';
import Assembler from 'stream-json/Assembler.js';
import { badRequest } from '../errors.js';

const DAY = 86400000;
export function archiveWindow(last) {
    return new Date(Date.parse(last) - 29 * DAY).toISOString().slice(0, 10);
}

export async function* archiveRecords(path, onTitle = () => {}) {
    const tokens = compose(
        fs.createReadStream(path),
        parser.parser({ streamKeys: false, streamStrings: false, streamNumbers: false }),
    );
    let depth = 0,
        field,
        messages = false,
        found = false,
        title,
        record;
    try {
        for await (const token of tokens) {
            const { name, value } = token;
            if (depth === 1 && name === 'keyValue') field = value;
            if (depth === 1 && name === 'stringValue' && field === 'name') title = value;
            if (depth === 1 && name === 'startArray' && field === 'messages') messages = found = true;
            if (messages && depth === 2 && name === 'startObject') record = new Assembler();
            if (record) record.consume(token);
            if (name === 'startArray' || name === 'startObject') depth++;
            if (name === 'endArray' || name === 'endObject') depth--;
            if (record?.done) {
                yield record.current;
                record = null;
            }
            if (messages && depth === 1 && name === 'endArray') messages = false;
        }
    } catch (error) {
        throw badRequest('Не удалось прочитать JSON Telegram: ' + error.message);
    } finally {
        tokens.destroy();
    }
    const normalized = String(title ?? '')
        .toLocaleUpperCase('ru')
        .replace(/[^\p{L}\d]+/gu, ' ')
        .trim();
    if (!found || !normalized.includes('ВЯЗЬМА БАРАХОЛКА'))
        throw badRequest('Выберите JSON чата «ВЯЗЬМА БАРАХОЛКА»');
    onTitle(title);
}

export function dateOf(raw) {
    const timestamp = raw.date_unixtime
        ? Number(raw.date_unixtime) * 1000
        : Date.parse(String(raw.date) + (/Z$|[+-]\d\d:\d\d$/.test(raw.date) ? '' : '+03:00'));
    if (!Number.isFinite(timestamp) || Math.abs(timestamp) > 8640000000000000 - 3 * 3600000) return null;
    const date = new Date(timestamp).toISOString();
    const day = new Date(timestamp + 3 * 3600000).toISOString().slice(0, 10);
    return { date, day };
}

export function messageOf(raw, parsed = dateOf(raw)) {
    if (raw.type !== 'message' || !Number.isSafeInteger(raw.id)) return null;
    const text = Array.isArray(raw.text)
        ? raw.text.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('')
        : raw.text;
    if (typeof text !== 'string' || !text.trim()) return null;
    if (!parsed) return null;
    const { date, day } = parsed;
    const match = text.match(
        /(?:^|[^\d+])(\d+(?:[ \u00a0]\d{3})*(?:[.,]\d+)?\s*(?:тыс\.?\s*)?(?:₽|руб(?:лей|ля|ль)?\.?|р\.)(?![\p{L}]))/iu,
    );
    const price =
        match && !/(?:куплю|купим|покупаю|ищу|бюджет|арендую)(?![\p{L}])/iu.test(text)
            ? match[1].trim()
            : null;
    return { id: raw.id, author: raw.from || raw.actor || 'Автор не указан', date, day, text, price };
}

export function* chunks(text, limit = 900) {
    let pos = 0;
    while (pos < text.length) {
        let end = Math.min(pos + limit, text.length);
        if (end < text.length) {
            const nearest = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf(' ', end));
            if (nearest > pos + limit / 2) end = nearest;
        }
        const part = text.slice(pos, end).trim();
        if (part) yield part;
        pos = end;
    }
}
