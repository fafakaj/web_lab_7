import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { CsvParser, CsvWriter, detectDelimiter, formatField, formatRow, unescapeFormula } from "../src/csv.js";

// Файл режется на куски по size байт: проверяем, что границы кусков не ломают разбор
async function parse(text, size = 3) {
    const bytes = Buffer.from(text);
    const chunks = [];
    for (let i = 0; i < bytes.length; i += size) {
        chunks.push(bytes.subarray(i, i + size));
    }
    const records = [];
    for await (const record of Readable.from(chunks).pipe(new CsvParser())) {
        records.push(record);
    }
    return records;
}

test("разбирает ; и , с заголовком и BOM", async () => {
    for (const size of [1, 2, 3, 7, 1000]) {
        const semicolon = await parse("﻿isu_id;full_name\r\n412345;Иванов Иван\r\n", size);
        assert.deepEqual(semicolon.map((r) => r.fields), [["isu_id", "full_name"], ["412345", "Иванов Иван"]]);

        const comma = await parse("a,b\n1,2\n", size);
        assert.deepEqual(comma.map((r) => r.fields), [["a", "b"], ["1", "2"]]);
    }
});

test("кавычки, \"\" и многострочные поля, в том числе через границы кусков", async () => {
    const text = 'a;b;c\r\n1;"он сказал ""привет""";"строка 1\r\nстрока 2"\r\n2;"x;y";""\r\n';
    for (const size of [1, 2, 3, 5, 1000]) {
        const records = await parse(text, size);
        assert.deepEqual(records.map((r) => r.fields), [
            ["a", "b", "c"],
            ["1", 'он сказал "привет"', "строка 1\r\nстрока 2"],
            ["2", "x;y", ""],
        ]);
        // Номер строки файла, где началась запись: многострочное поле занимает две строки
        assert.deepEqual(records.map((r) => r.line), [1, 2, 4]);
    }
});

test("пустые строки пропускаются, последняя строка без перевода строки читается", async () => {
    const records = await parse("a;b\n\n1;2\n\r\n3;4");
    assert.deepEqual(records.map((r) => r.fields), [["a", "b"], ["1", "2"], ["3", "4"]]);
});

test("незакрытая кавычка — ошибка с номером строки", async () => {
    await assert.rejects(parse('a;b\n1;"без конца\n'), { line: 2 });
});

test("формат значений: экранирование и защита от формул", () => {
    assert.equal(formatField("просто"), "просто");
    assert.equal(formatField('с "кавычкой"'), '"с ""кавычкой"""');
    assert.equal(formatField("a;b"), '"a;b"');
    assert.equal(formatField("две\nстроки"), '"две\nстроки"');
    assert.equal(formatField("=1+1"), "'=1+1");
    assert.equal(formatField(null), "");
    assert.equal(formatRow(["1", "2"]), "1;2\r\n");
    assert.equal(unescapeFormula("'=1+1"), "=1+1");
    assert.equal(unescapeFormula("'обычный"), "'обычный");
});

test("определение разделителя не учитывает разделители в кавычках", () => {
    assert.equal(detectDelimiter('"a,b,c";d;e'), ";");
    assert.equal(detectDelimiter("a,b;c,d"), ",");
});

test("экспорт и обратный разбор дают те же значения", async () => {
    const rows = [["412345", 'заметка с "кавычками"; и разделителем\nи переносом'], ["412346", "=SUM(A1)"]];
    const writer = new CsvWriter({ header: ["isu_id", "notes"], toValues: (row) => row, chunkSize: 10 });
    const chunks = [];
    for await (const chunk of Readable.from(rows).pipe(writer)) {
        chunks.push(chunk);
    }
    const records = await parse(Buffer.concat(chunks).toString(), 4);
    assert.deepEqual(records.slice(1).map((r) => [r.fields[0], unescapeFormula(r.fields[1])]), rows);
});
