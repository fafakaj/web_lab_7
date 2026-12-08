import "server-only";
import { apiRequest } from "./api.js";

export const STUDENTS_TAG = "students";
export const ME_TAG = "me";

export function studentTag(isu) {
    return `student:${isu}`;
}

export function studentPath(isu) {
    return `/requests/${encodeURIComponent(isu)}`;
}

export function getStudents(params) {
    const active = Object.entries(params).filter(([, value]) => value !== "" && value !== null);
    const query = new URLSearchParams(active).toString();
    return apiRequest("GET", query ? `/requests?${query}` : "/requests", { tags: [STUDENTS_TAG] });
}

export function getStudent(isu) {
    return apiRequest("GET", studentPath(isu), { tags: [STUDENTS_TAG, studentTag(isu)] });
}

export function getMe() {
    return apiRequest("GET", "/auth/me", { tags: [ME_TAG] });
}
