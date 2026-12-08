export class ApiError extends Error {
    constructor(status, code, message, details = []) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

export function errorMessage(error) {
    if (!error) {
        return "";
    }
    if (!(error instanceof ApiError)) {
        return "Непредвиденная ошибка в приложении";
    }
    if (error.status === 403) {
        return "Недостаточно прав для этого действия";
    }
    if (error.status === 0 || (error.status >= 502 && error.status <= 504)) {
        return "Сервер недоступен. Проверьте, что он запущен, и повторите попытку";
    }
    if (error.status >= 500) {
        return "Внутренняя ошибка сервера. Попробуйте позже";
    }
    return error.message;
}

export function fieldErrors(error) {
    const errors = {};
    for (const detail of error?.details ?? []) {
        errors[detail.field] = detail.message;
    }
    return errors;
}

export function toFormError(error) {
    return { message: errorMessage(error), fields: fieldErrors(error) };
}
