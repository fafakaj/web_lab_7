// Assemble a self-contained, offline report. Never embed chat bodies, author names or contact data.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw Error('Укажите каталог с результатами compare.js');
const read = name => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
const asset = (name, encoding = 'base64') =>
    readFileSync(new URL('../../frontend/public/ui/' + name, import.meta.url), encoding);
const keys = ['fixed', 'whole', 'capped', 'offers'];
const summary = read('summary');
const methods = keys.map(read);
const rows = methods[3].map(({question, group, price, pairs}, i) => ({
    question, group, price, pairs,
    results: methods.map(method => {
        const r = method[i];
        if (r.question !== question || r.price !== price || JSON.stringify(r.pairs) !== JSON.stringify(pairs))
            throw Error('Разные эталоны на строке ' + (i+1));
        return {ok:r.correct, amounts:[...new Set(r.amounts)], rank:r.rank, evidence:r.present,
            ids:[...new Set(r.sources.map(s=>s.id))]};
    }),
}));
const stats = keys.map((k,i) => {
    const s = summary.strategies[k];
    if (s.correct !== rows.filter(row => row.results[i].ok).length || s.n !== rows.length)
        throw Error('Проверьте сводку ' + k);
    return s;
});
const data = JSON.stringify({rows, stats}).replaceAll('<', '\\u003c');
const page = readFileSync(new URL('./report-template.html',import.meta.url),'utf8')
    .replace('__FONT__', () => asset('monocraft.woff2'))
    .replace('__LICENSE__', () => asset('Monocraft-LICENSE.txt','utf8'))
    .replace('__VILLAGE__', () => asset('square.webp'))
    .replace('__DATA__', () => data);
writeFileSync(join(dir,'Сравнение-поиска.html'),page);
