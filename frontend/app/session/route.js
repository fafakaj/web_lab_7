import { getCurrentUser } from "@/lib/api.js";

export const dynamic = "force-dynamic";

// Нужен WebSocket-клиенту перед подключением и продлением входа: middleware уже обновил cookie
// access_token, если он истекал. Ответ — только «вход есть» (204) или «нет» (401), без токенов
export async function GET() {
    const user = await getCurrentUser();
    return new Response(null, { status: user ? 204 : 401, headers: { "Cache-Control": "no-store" } });
}
