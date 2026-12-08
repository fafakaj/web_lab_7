import Link from "next/link";
import { COLUMNS_HINT } from "./columns.js";
import ImportForm from "./ImportForm.js";

export const metadata = { title: "Импорт CSV" };

export default function ImportPage() {
    return (
        <>
            <h2>Импорт студентов из CSV</h2>
            <p>
                Файл в кодировке UTF-8, разделитель «;» или «,», первая строка — заголовок с колонками:{" "}
                <code>{COLUMNS_HINT}</code>. Колонки <code>check_out</code> и <code>notes</code> можно не указывать.
                Удобнее всего взять за образец файл <Link href="/students">экспорта</Link>.
            </p>
            <ImportForm />
        </>
    );
}
