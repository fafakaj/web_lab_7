// Reproduce the old 900-character baseline. Never used by the live indexer.
export function* chunks(text, limit = 900) {
    let pos = 0;
    while (pos < text.length) {
        let end = Math.min(pos + limit, text.length);
        if (end < text.length) {
            const nearest = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf(' ', end));
            if (nearest > pos + limit / 2) end = nearest;
            if (end > pos + 1 && /[\uD800-\uDBFF]/u.test(text[end - 1])) end--;
        }
        const part = text.slice(pos, end).trim();
        if (part) yield part;
        pos = end;
    }
}
