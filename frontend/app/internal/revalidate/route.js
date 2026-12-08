import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";

const ALLOWED_TAG = /^(students|audit|student:[0-9]{6})$/;

function validKey(given) {
    const expected = Buffer.from(process.env.SERVICE_KEY ?? "");
    const actual = Buffer.from(given ?? "");
    return expected.length > 0 && actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Node-сервис сообщает, что данные изменились (форма в другой вкладке, импорт, Swagger), —
// сбрасываем Data Cache по тегам. Снаружи адрес закрыт nginx, внутри сети Docker — служебным ключом
export async function POST(request) {
    if (!validKey(request.headers.get("x-service-key"))) {
        return Response.json({ error: { status: 401, code: "UNAUTHORIZED", message: "Неверный служебный ключ" } }, { status: 401 });
    }
    const body = await request.json().catch(() => null);
    const tags = Array.isArray(body?.tags) ? body.tags.filter((tag) => typeof tag === "string" && ALLOWED_TAG.test(tag)) : [];
    tags.forEach((tag) => revalidateTag(tag));
    return new Response(null, { status: 204 });
}
