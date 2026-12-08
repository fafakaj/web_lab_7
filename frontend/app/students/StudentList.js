import { redirect } from "next/navigation";
import { getStudents } from "@/lib/students.js";
import { errorMessage } from "@/lib/errors.js";
import { listHref } from "@/lib/listParams.js";
import LiveList from "@/components/LiveList.js";

export default async function StudentList({ params, isAdmin }) {
    let data;
    try {
        data = await getStudents(params);
    } catch (error) {
        // Некорректные параметры в адресной строке — показываем причину на месте, остальное — в error.js
        if (error.status !== 400 && error.status !== 422) {
            throw error;
        }
        const message = [errorMessage(error), ...error.details.map(detail => detail.message)].join(". ");
        return <LiveList kind="students" initialHref={listHref(params)} initial={{error:message}} isAdmin={isAdmin} />;
    }

    // Страница опустела (например, удалили последнего студента на ней) — переходим на последнюю непустую
    if (data.items.length === 0 && data.page > 1) {
        redirect(listHref({ ...params, page: Math.max(1, Math.ceil(data.total / data.size)) }));
    }

    return <LiveList kind="students" initialHref={listHref(params)} initial={{data}} isAdmin={isAdmin} />;
}
