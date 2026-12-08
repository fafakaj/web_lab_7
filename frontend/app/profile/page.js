import { getMe } from "@/lib/students.js";

export const metadata = { title: "Профиль" };

export default async function ProfilePage() {
    const me = await getMe();
    const isAdmin = me.role === "ADMIN";

    return (
        <>
            <h2>Профиль</h2>
            <dl className="details">
                <dt>Логин</dt>
                <dd>{me.username}</dd>
                <dt>Почта</dt>
                <dd>{me.email}</dd>
                <dt>Роль</dt>
                <dd>{isAdmin ? "Администратор (ADMIN)" : "Пользователь (USER)"}</dd>
                <dt>Права</dt>
                <dd>{isAdmin ? "просмотр, создание, изменение и удаление студентов" : "только просмотр студентов"}</dd>
                <dt>ID</dt>
                <dd>{me.id}</dd>
            </dl>
        </>
    );
}
