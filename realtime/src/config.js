function required(name) {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Не задана переменная окружения ${name}`);
    }
    return value;
}

export const config = {
    port: Number(process.env.PORT ?? 4000),
    // Java-backend: проверка пользователя и все изменения студентов
    backendUrl: process.env.BACKEND_URL ?? "http://localhost:8080",
    // Next-сервер: сброс Data Cache после изменений
    frontendUrl: process.env.FRONTEND_URL ?? "http://localhost:3000",
    // Общий ключ служебных запросов Java → Node и Node → Next. Браузеру не известен
    serviceKey: required("SERVICE_KEY"),
    dataDir: process.env.DATA_DIR ?? "./data",
};
