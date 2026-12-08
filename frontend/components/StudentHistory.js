import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { getAudit } from "@/lib/audit.js";
import { errorMessage } from "@/lib/errors.js";
import AuditTable from "./AuditTable.js";
import ErrorMessage from "./ErrorMessage.js";

const HISTORY_SIZE = 5;

// Последние записи журнала по студенту (только ADMIN). Если Node-сервис недоступен,
// досье всё равно открывается — данные студента приходят из Java
export default async function StudentHistory({ isu }) {
    const params = { isu_id: isu, action: "", actor: "", page: 1, size: HISTORY_SIZE };
    let data;
    try {
        data = await getAudit(params);
    } catch (error) {
        unstable_rethrow(error);
        return (
            <section className="history">
                <h3>История изменений</h3>
                <ErrorMessage text={`Журнал недоступен: ${errorMessage(error)}`} />
            </section>
        );
    }

    return (
        <section className="history">
            <h3>История изменений</h3>
            <AuditTable initial={data.items} params={params} live compact />
            {data.total > HISTORY_SIZE && <p><Link href={`/audit?isu_id=${isu}`}>Вся история ({data.total}) →</Link></p>}
        </section>
    );
}
