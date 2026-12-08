"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

function NavLink({ href, end, children }) {
    const pathname = usePathname();
    const active = end ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
    return <Link href={href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>{children}</Link>;
}

export default function NavLinks({ user }) {
    return (
        <nav>
            {user ? (
                <>
                    <NavLink href="/students" end>Список студентов</NavLink>
                    {user.role === "ADMIN" && (
                        <>
                            <NavLink href="/students/new" end>Добавить студента</NavLink>
                            <NavLink href="/students/import" end>Импорт CSV</NavLink>
                            <NavLink href="/audit">Журнал</NavLink>
                        </>
                    )}
                    <NavLink href="/rag">Барахолка</NavLink>
                    <NavLink href="/profile">Профиль</NavLink>
                </>
            ) : (
                <>
                    <NavLink href="/login">Вход</NavLink>
                    <NavLink href="/register">Регистрация</NavLink>
                </>
            )}
        </nav>
    );
}
