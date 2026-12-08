import LoginForm from "./LoginForm.js";

export const metadata = { title: "Вход" };

export default async function LoginPage({ searchParams }) {
    const { from, expired } = await searchParams;

    return (
        <>
            <h2>Вход</h2>
            {expired && <p className="notice">Сессия истекла, войдите снова</p>}
            <LoginForm from={typeof from === "string" ? from : ""} />
        </>
    );
}
