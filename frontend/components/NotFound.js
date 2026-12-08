import Link from "next/link";

export default function NotFound({ text = "Такой страницы нет" }) {
    return (
        <>
            <h2>Не найдено</h2>
            <p>{text}</p>
            <p><Link href="/students">Вернуться к списку студентов</Link></p>
        </>
    );
}
