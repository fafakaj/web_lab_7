import ErrorMessage from "@/components/ErrorMessage.js";

export const metadata = { title: "Нет доступа" };

// Сюда middleware переписывает запрос (rewrite со статусом 403), если у пользователя нет роли ADMIN
export default function ForbiddenPage() {
    return (
        <>
            <h2>Нет доступа</h2>
            <ErrorMessage text="Недостаточно прав для этого действия" />
        </>
    );
}
