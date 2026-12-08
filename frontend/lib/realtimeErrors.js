// Текст ошибки Node-сервиса для пользователя (ошибки приходят в формате Java-backend)
export function errorMessage(error) {
    if (!error) {
        return "";
    }
    if (error.status === 0 || error.status === undefined) {
        return error.message || "Нет соединения с сервисом";
    }
    if (error.status === 403) {
        return "Недостаточно прав для этого действия";
    }
    if (error.status >= 500) {
        return "Ошибка сервиса. Попробуйте позже";
    }
    const details = error.details?.map((detail) => detail.message) ?? [];
    return [error.message, ...details].join(". ");
}
