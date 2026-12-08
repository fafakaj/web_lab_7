import { getAudit } from "@/lib/audit.js";
import { errorMessage } from "@/lib/errors.js";
import { auditHref } from "@/lib/auditParams.js";
import LiveList from "@/components/LiveList.js";

export default async function AuditList({ params }) {
    let data;
    try {
        data = await getAudit(params);
    } catch (error) {
        if (error.status !== 422) {
            throw error;
        }
        const message = [errorMessage(error), ...error.details.map(detail => detail.message)].join(". ");
        return <LiveList kind="audit" initialHref={auditHref(params)} initial={{error:message}} />;
    }
    return <LiveList kind="audit" initialHref={auditHref(params)} initial={{data}} />;
}
