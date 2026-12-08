import { StringDecoder } from "node:string_decoder";
import { Transform } from "node:stream";

const BOM = "﻿";
const MAX_FIELD_LENGTH = 2_000;
// Excel выполняет значение как формулу, если оно начинается с одного из этих символов (CSV injection)
const FORMULA_START = /^[=+\-@\t\r]/;

// Разбор CSV по RFC 4180 потоком: Buffer на входе → { line, fields } на выходе.
// - поле в кавычках может содержать разделитель, перенос строки и "" (экранированная кавычка);
// - строки разделяются \n или \r\n;
// - BOM в начале файла отбрасывается, кодировка — UTF-8 (StringDecoder склеивает символ,
//   разрезанный между двумя кусками файла);
// - разделитель (; или ,) определяется по первой строке.
// line — номер строки файла, где началась запись (для отчёта об ошибках)
export class CsvParser extends Transform {
    constructor() {
        super({ readableObjectMode: true, readableHighWaterMark: 16 });
        this.decoder = new StringDecoder("utf8");
        this.delimiter = null;
        this.pending = "";
        this.started = false;

        this.field = "";
        this.fields = [];
        this.quoted = false;
        this.afterQuote = false;
        this.line = 1;
        this.recordLine = 1;
        this.fieldTooLong = false;
        this.lastWasCR = false;
        this.bytesIn = 0;
    }

    _transform(chunk, encoding, callback) {
        this.bytesIn += chunk.length;
        let text = this.decoder.write(chunk);
        if (!this.started) {
            this.pending += text;
            // Разделитель определяем по первой строке целиком
            if (!this.pending.includes("\n") && this.pending.length < 64 * 1024) {
                return callback();
            }
            text = this.begin();
        }
        this.parse(text);
        callback();
    }

    _flush(callback) {
        let text = this.decoder.end();
        if (!this.started) {
            this.pending += text;
            text = this.begin();
        }
        this.parse(text);
        if (this.quoted) {
            return callback(new CsvError(this.recordLine, "Незакрытая кавычка: запись не завершена до конца файла"));
        }
        if (this.field !== "" || this.fields.length > 0) {
            this.endRecord();
        }
        callback();
    }

    begin() {
        this.started = true;
        let text = this.pending;
        this.pending = "";
        if (text.startsWith(BOM)) {
            text = text.slice(1);
        }
        this.delimiter = detectDelimiter(text.split("\n", 1)[0]);
        return text;
    }

    parse(text) {
        for (let i = 0; i < text.length; i++) {
            const char = text[i];

            if (this.quoted) {
                if (char === '"') {
                    // Закрывающая кавычка или первая половина "" — решит следующий символ,
                    // даже если он придёт в следующем куске файла
                    this.quoted = false;
                    this.afterQuote = true;
                } else {
                    if (char === "\n") {
                        this.line++;
                    }
                    this.append(char);
                }
                continue;
            }

            if (char === '"') {
                if (this.afterQuote) {
                    this.append('"');
                    this.quoted = true;
                } else if (this.field === "") {
                    this.quoted = true;
                } else {
                    this.append(char);
                }
            } else if (char === this.delimiter) {
                this.endField();
            } else if (char === "\n" || char === "\r") {
                // \r\n, \n и одинокий \r — конец записи. \n сразу после \r (в том числе
                // в следующем куске) не создаёт пустую запись: пустые записи отбрасываются
                if (!(char === "\n" && this.lastWasCR)) {
                    this.line++;
                }
                this.endRecord();
                this.recordLine = this.line;
            } else {
                this.append(char);
            }
            this.afterQuote = false;
            this.lastWasCR = char === "\r";
        }
    }

    append(char) {
        if (this.field.length < MAX_FIELD_LENGTH) {
            this.field += char;
        } else {
            this.fieldTooLong = true;
        }
    }

    endField() {
        this.fields.push(this.field);
        this.field = "";
        this.afterQuote = false;
    }

    endRecord() {
        this.endField();
        const empty = this.fields.length === 1 && this.fields[0] === "";
        if (!empty) {
            this.push({ line: this.recordLine, fields: this.fields, tooLong: this.fieldTooLong });
        }
        this.fields = [];
        this.fieldTooLong = false;
    }
}

export class CsvError extends Error {
    constructor(line, message) {
        super(message);
        this.line = line;
    }
}

// Разделитель, которого больше в заголовке вне кавычек. Русский Excel сохраняет CSV через ;
export function detectDelimiter(headerLine) {
    let semicolons = 0;
    let commas = 0;
    let quoted = false;
    for (const char of headerLine) {
        if (char === '"') {
            quoted = !quoted;
        } else if (!quoted && char === ";") {
            semicolons++;
        } else if (!quoted && char === ",") {
            commas++;
        }
    }
    return commas > semicolons ? "," : ";";
}

// Значение в кавычки, если в нём есть разделитель, кавычка или перенос строки; кавычки удваиваются.
// Текст, похожий на формулу, получает в начале апостроф — Excel покажет его как текст
export function formatField(value, delimiter = ";") {
    let text = value === null || value === undefined ? "" : String(value);
    if (typeof value === "string" && FORMULA_START.test(text)) {
        text = "'" + text;
    }
    if (text.includes(delimiter) || text.includes('"') || text.includes("\n") || text.includes("\r")) {
        return '"' + text.replaceAll('"', '""') + '"';
    }
    return text;
}

// Обратное к защите от формул: апостроф перед =, +, -, @ добавлен при экспорте
export function unescapeFormula(text) {
    return text.startsWith("'") && FORMULA_START.test(text.slice(1)) ? text.slice(1) : text;
}

export function formatRow(values, delimiter = ";") {
    return values.map((value) => formatField(value, delimiter)).join(delimiter) + "\r\n";
}

// Строки CSV собираются в куски около 16 КБ: одна часть передаётся бинарным сообщением WebSocket
export class CsvWriter extends Transform {
    constructor({ header, toValues, chunkSize = 16 * 1024 }) {
        super({ writableObjectMode: true });
        this.toValues = toValues;
        this.chunkSize = chunkSize;
        this.buffer = BOM + formatRow(header);
        this.rows = 0;
    }

    _transform(item, encoding, callback) {
        this.buffer += formatRow(this.toValues(item));
        this.rows++;
        if (Buffer.byteLength(this.buffer) >= this.chunkSize) {
            this.push(Buffer.from(this.buffer));
            this.buffer = "";
        }
        callback();
    }

    _flush(callback) {
        if (this.buffer) {
            this.push(Buffer.from(this.buffer));
        }
        callback();
    }
}
