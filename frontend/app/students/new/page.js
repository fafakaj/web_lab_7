import { emptyStudent } from "@/lib/student.js";
import StudentForm from "@/components/StudentForm.js";

export const metadata = { title: "Новый студент" };

export default function NewStudentPage() {
    return (
        <>
            <h2>Новый студент</h2>
            <StudentForm initial={emptyStudent()} isu={null} />
        </>
    );
}
