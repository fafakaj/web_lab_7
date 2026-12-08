"use client";

import {useEffect, useState} from "react";
import {formatDate, getDormitoryName} from "@/lib/student";
import StaleBanner from "./StaleBanner";
import {useRealtime} from "./RealtimeProvider";

export default function StudentDetails({initial}) {
    const [student, setStudent] = useState(initial);
    const {client} = useRealtime();
    useEffect(() => setStudent(initial), [initial]);
    async function refresh() {
        setStudent(await client.request("student.get", {isu:initial.isu_id}));
    }
    return <>
        <StaleBanner isu={student.isu_id} onRefresh={refresh} />
            <dl className="details">
                <dt>ФИО</dt>
                <dd>{student.full_name}</dd>
                <dt>ИСУ</dt>
                <dd>{student.isu_id}</dd>
                <dt>Группа</dt>
                <dd>{student.group}</dd>
                <dt>Общежитие</dt>
                <dd>{getDormitoryName(student.dormitory)}</dd>
                <dt>Комната</dt>
                <dd>{student.room}</dd>
                <dt>Дата заселения</dt>
                <dd>{formatDate(student.check_in)}</dd>
                <dt>Дата выселения</dt>
                <dd>{student.check_out ? formatDate(student.check_out) : "проживает сейчас"}</dd>
                <dt>Иностранец</dt>
                <dd>{student.is_foreign ? "Да" : "Нет"}</dd>
                <dt>Заметки</dt>
                <dd>{student.notes || "—"}</dd>
            </dl>
    </>;
}
