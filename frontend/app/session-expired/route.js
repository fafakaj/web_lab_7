import { cookies } from "next/headers";
import { clearSession } from "@/lib/session.js";

// Backend отклонил токен (401) во время рендера. В серверном компоненте cookie менять нельзя,
// поэтому рендер перенаправляет сюда: удаляем сессию и отправляем на вход.
export async function GET() {
    clearSession(await cookies());
    return new Response(null, { status: 307, headers: { Location: "/login?expired=1" } });
}
