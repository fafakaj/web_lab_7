import { toStudentForm } from "@/lib/student.js";
import StudentForm from "@/components/StudentForm.js";
import { loadStudent } from "../loadStudent.js";

export const metadata = { title: "Изменение данных студента" };

export default async function EditStudentPage({ params }) {
    const { id } = await params;
    const student = await loadStudent(id);

    return (
        <>
            <h2>Изменение данных студента</h2>
            <StudentForm key={JSON.stringify(student)} initial={toStudentForm(student)} isu={student.isu_id} />
        </>
    );
}
