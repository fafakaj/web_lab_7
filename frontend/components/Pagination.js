import Link from "next/link";
import { listHref } from "@/lib/listParams.js";

function PageLink({ params, page, disabled, href, children }) {
    if (disabled) {
        return <button type="button" disabled>{children}</button>;
    }
    return <Link className="button" href={href({ ...params, page })} prefetch={false} onNavigate={event => {
        event.preventDefault();
        history.pushState(null, "", href({ ...params, page }));
    }}>{children}</Link>;
}

// href — адрес страницы по параметрам: список студентов или журнал
export default function Pagination({ params, page, size, total, href = listHref, label = "всего студентов" }) {
    const pages = Math.max(1, Math.ceil(total / size));

    return (
        <div className="pagination">
            <span>Страница {page} из {pages}, {label}: {total}</span>
            <span>
                <PageLink params={params} page={page - 1} disabled={page <= 1} href={href}>← Назад</PageLink>
                {" "}
                <PageLink params={params} page={page + 1} disabled={page >= pages} href={href}>Вперёд →</PageLink>
            </span>
        </div>
    );
}
