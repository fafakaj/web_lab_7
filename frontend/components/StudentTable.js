import Link from "next/link";
import { formatPeriod, getDormitoryName } from "@/lib/student.js";
import DeleteStudent from "./DeleteStudent.js";
import LinkPending from "./LinkPending.js";

export default function StudentTable({ students, isAdmin, onDeleted }) {
    if (students.length === 0) {
        return <p>Студенты не найдены. Измените фильтры.</p>;
    }

    return (
        <table id="students-table">
            <thead>
                <tr>
                    <th>ФИО</th>
                    <th>ИСУ</th>
                    <th>Группа</th>
                    <th>Общежитие</th>
                    <th>Комната</th>
                    <th>Проживание</th>
                    <th>Иностранец</th>
                    <th>Действия</th>
                </tr>
            </thead>
            <tbody>
                {students.map((student) => (
                    <tr key={student.isu_id}>
                        <td data-label="ФИО">{student.full_name}</td>
                        <td data-label="ИСУ">{student.isu_id}</td>
                        <td data-label="Группа">{student.group}</td>
                        <td data-label="Общежитие">{getDormitoryName(student.dormitory)}</td>
                        <td data-label="Комната">{student.room}</td>
                        <td data-label="Проживание">{formatPeriod(student.check_in, student.check_out)}</td>
                        <td data-label="Иностранец">{student.is_foreign ? "Да" : "Нет"}</td>
                        <td>
                            <Link href={`/students/${student.isu_id}`}>Досье<LinkPending /></Link>
                            {isAdmin && <DeleteStudent isu={student.isu_id} onDeleted={onDeleted} />}
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
