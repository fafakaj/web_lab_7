import Link from "next/link";
import { logout } from "@/actions/auth.js";
import { getCurrentUser } from "@/lib/api.js";
import ConnectionStatus from "./ConnectionStatus.js";
import NavLinks from "./NavLinks.js";
import Notifications from "./Notifications.js";

export default async function Header() {
    const user = await getCurrentUser();

    return (
        <header className="lab-header" data-guest={user ? undefined : "true"}>
            <div className="header-row">
                <h1><Link href="/students" className="title-link">Вязьма</Link></h1>
                {user && (
                    <div className="user-panel">
                        <ConnectionStatus />
                        <Notifications />
                        <span>{user.username} ({user.role})</span>
                        <form action={logout}>
                            <button type="submit">Выйти</button>
                        </form>
                    </div>
                )}
            </div>
            <NavLinks user={user} />
        </header>
    );
}
