import Link from "next/link";
import { getCurrentUser } from "@/lib/api.js";
import DeleteStudent from "@/components/DeleteStudent.js";
import StudentDetails from "@/components/StudentDetails.js";
import StudentHistory from "@/components/StudentHistory.js";
import { loadStudent } from "./loadStudent.js";

export async function generateMetadata({ params }) {
    const { id } = await params;
    const student = await loadStudent(id);
    return { title: student.full_name };
}

export default async function StudentPage({ params }) {
    const { id } = await params;
    const [student, user] = await Promise.all([loadStudent(id), getCurrentUser()]);
    const isAdmin = user?.role === "ADMIN";

    return (
        <>
            <h2>Досье студента</h2>
            <StudentDetails initial={student} />
            <div className="actions">
                <Link href="/students">← К списку</Link>
                {isAdmin && <DeleteStudent isu={student.isu_id} backToList />}
            </div>
            {isAdmin && <StudentHistory isu={student.isu_id} />}
        </>
    );
}
