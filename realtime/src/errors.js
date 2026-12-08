// Ошибка в формате Java-backend: { error: { status, code, message, details } }.
// status 0 — Java недоступна (сеть, тайм-аут)
export class ApiError extends Error {
    constructor(status, code, message, details = []) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }

    toJSON() {
        return { status: this.status, code: this.code, message: this.message, details: this.details };
    }
}

export const badRequest = (message, details) => new ApiError(400, "INVALID_REQUEST", message, details);
export const unauthorized = (message = "Нужно войти") => new ApiError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "Недостаточно прав для этого действия") => new ApiError(403, "FORBIDDEN", message);
export const notFound = (message = "Не найдено") => new ApiError(404, "NOT_FOUND", message);
export const conflict = (message) => new ApiError(409, "CONFLICT", message);

export function toApiError(error) {
    if (error instanceof ApiError) {
        return error;
    }
    console.error(error);
    return new ApiError(500, "INTERNAL_ERROR", "Внутренняя ошибка сервиса");
}
