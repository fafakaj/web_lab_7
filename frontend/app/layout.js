import Header from "@/components/Header.js";
import RealtimeProvider from "@/components/RealtimeProvider.js";
import { getCurrentUser } from "@/lib/api.js";
import "./globals.css";

export const metadata = {
    title: {
        default: "Управление студентами",
        template: "%s — Управление студентами",
    },
    icons: "/ui/ledger.png",
};

export const viewport = {
    width: "device-width",
    initialScale: 1,
};

// RealtimeProvider держит одно WebSocket-соединение на вкладку: layout не перемонтируется
// при переходах между страницами, поэтому соединение не рвётся
export default async function RootLayout({ children }) {
    const user = await getCurrentUser();

    return (
        <html lang="ru">
            <body>
                <RealtimeProvider user={user}>
                    <Header />
                    <main>{children}</main>
                </RealtimeProvider>
            </body>
        </html>
    );
}
