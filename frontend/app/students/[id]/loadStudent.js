import "server-only";
import { notFound } from "next/navigation";
import { PATTERNS } from "@/lib/student.js";
import { getStudent } from "@/lib/students.js";

// Общая загрузка для досье, его заголовка и формы изменения. Повторные вызовы в одном запросе
// берутся из Data Cache Next, второго запроса к backend нет.
export async function loadStudent(id) {
    if (!PATTERNS.isu.test(id)) {
        notFound();
    }
    try {
        return await getStudent(id);
    } catch (error) {
        if (error.status === 404) {
            notFound();
        }
        throw error;
    }
}
