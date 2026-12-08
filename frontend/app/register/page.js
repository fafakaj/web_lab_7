import RegisterForm from "./RegisterForm.js";

export const metadata = { title: "Регистрация" };

export default function RegisterPage() {
    return (
        <>
            <h2>Регистрация</h2>
            <RegisterForm />
        </>
    );
}
