"use client";

import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fieldErrors } from "@/lib/errors.js";
import { DORMITORIES, EARLIEST_CHECK_IN, toStudentForm, toStudentRequest, validateStudent } from "@/lib/student.js";
import ErrorMessage from "./ErrorMessage.js";
import EditConflictWarning from "./EditConflictWarning";
import Field from "./Field.js";
import { useRealtime } from "./RealtimeProvider.js";

// isu — ИСУ изменяемого студента или null для нового
export default function StudentForm({ initial, isu }) {
    const isEdit = Boolean(isu);
    const [value, setValue] = useState(initial);
    const [errors, setErrors] = useState({});
    const realtime = useRealtime();
    const router = useRouter();
    const [result, save, pending] = useActionState(async (_, form) => {
        if (realtime.status !== "online") return {message: "Нет связи с сервером"};
        const {isu_id, ...fields} = toStudentRequest(form);
        try {
            const saved = await realtime.client.request(isEdit ? "student.update" : "student.create", {isu: isu || isu_id, fields});
            router.push("/students/" + saved.isu_id);
            router.refresh();
            return null;
        } catch (error) {
            return {message: error.message, fields: fieldErrors(error)};
        }
    }, null);

    function handleChange(event) {
        const { name, type, checked } = event.target;
        setValue({ ...value, [name]: type === "checkbox" ? checked : event.target.value });
    }

    function handleSubmit(event) {
        event.preventDefault();
        const found = validateStudent(value);
        setErrors(found);
        if (Object.keys(found).length === 0) {
            // Своё изменение: в этой вкладке не показывать о нём уведомление
            realtime?.markOwnChange(isu ?? value.isu_id);
            startTransition(() => save(value));
        }
    }

    const shown = { ...result?.fields, ...errors };

    return (
        <>
            {isEdit && <EditConflictWarning isu={isu} onReload={async () => {
                const student = await realtime.client.request("student.get", {isu});
                setValue(toStudentForm(student));
                setErrors({});
            }} />}
            <ErrorMessage text={result?.message} />
            <form id="student-form" onSubmit={handleSubmit} noValidate>
                <Field id="isu_id" label="ИСУ" error={shown.isu_id}>
                    <input id="isu_id" name="isu_id" value={value.isu_id} onChange={handleChange} disabled={isEdit}
                           required maxLength={6} inputMode="numeric" placeholder="412345" />
                </Field>
                <Field id="full_name" label="ФИО" error={shown.full_name}>
                    <input id="full_name" name="full_name" value={value.full_name} onChange={handleChange}
                           required minLength={5} maxLength={100} placeholder="Иванов Иван Иванович" />
                </Field>
                <Field id="group" label="Группа" error={shown.group}>
                    <input id="group" name="group" value={value.group} onChange={handleChange}
                           required maxLength={5} placeholder="M3301" />
                </Field>
                <Field id="dormitory" label="Общежитие" error={shown.dormitory}>
                    <select id="dormitory" name="dormitory" value={value.dormitory} onChange={handleChange} required>
                        <option value="">Выберите общежитие</option>
                        {Object.entries(DORMITORIES).map(([code, name]) => (
                            <option key={code} value={code}>{name}</option>
                        ))}
                    </select>
                </Field>
                <Field id="room" label="Комната" error={shown.room}>
                    <input id="room" name="room" value={value.room} onChange={handleChange}
                           required maxLength={4} inputMode="numeric" placeholder="1205" />
                </Field>
                <Field id="check_in" label="Дата заселения" error={shown.check_in}>
                    <input id="check_in" name="check_in" type="date" value={value.check_in} onChange={handleChange}
                           required min={EARLIEST_CHECK_IN} />
                </Field>
                <Field id="check_out" label="Дата выселения (пусто — проживает сейчас)" error={shown.check_out}>
                    <input id="check_out" name="check_out" type="date" value={value.check_out} onChange={handleChange}
                           min={value.check_in || EARLIEST_CHECK_IN} />
                </Field>
                <p>
                    <label className="checkbox-label">
                        <input type="checkbox" name="is_foreign" checked={value.is_foreign} onChange={handleChange} />
                        {" "}Иностранный студент
                    </label>
                </p>
                <Field id="notes" label="Заметки" error={shown.notes} wide>
                    <textarea id="notes" name="notes" rows={4} value={value.notes} onChange={handleChange} maxLength={500} />
                </Field>
                <p className="form-row-wide">
                    <button type="submit" className="button-primary" disabled={pending}>
                        {pending ? "Сохранение…" : isEdit ? "Сохранить изменения" : "Добавить студента"}
                    </button>
                </p>
            </form>
            <p><Link href={isEdit ? `/students/${isu}` : "/students"}>Отмена</Link></p>
        </>
    );
}
