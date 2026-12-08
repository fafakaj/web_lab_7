import { Suspense } from "react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/api.js";
import { parseListParams, toSearchString } from "@/lib/listParams.js";
import Filters from "@/components/Filters.js";
import ExportButton from "@/components/ExportButton.js";
import Loader from "@/components/Loader.js";
import StudentList from "./StudentList.js";

export const metadata = { title: "Список студентов" };

// Заголовок и фильтры уходят в браузер сразу, таблица догружается потоком (Suspense).
// key меняется вместе с параметрами, поэтому при смене фильтров снова показывается «Загрузка…»
export default async function StudentsPage({ searchParams }) {
    const params = parseListParams(await searchParams);
    const user = await getCurrentUser();
    const isAdmin = user?.role === "ADMIN";

    return (
        <>
            <h2>Список студентов</h2>
            <p className="actions">
                {isAdmin && <Link className="button button-primary" href="/students/new">Добавить студента</Link>}
                {isAdmin && <Link className="button" href="/students/import">Импорт CSV</Link>}
                <ExportButton />
            </p>
            <Filters />
            <Suspense key={toSearchString(params)} fallback={<Loader />}>
                <StudentList params={params} isAdmin={isAdmin} />
            </Suspense>
        </>
    );
}
