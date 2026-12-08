"""Сквозная проверка форм, CSV и журнала на явно указанном локальном стенде."""
import argparse
import csv
import os
import secrets
from io import StringIO
from pathlib import Path
from urllib.parse import urlparse
import json

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--base", required=True)
base = parser.parse_args().base.rstrip("/")
if urlparse(base).hostname not in ("localhost", "127.0.0.1", "::1"):
    parser.error("Укажите локальный учебный стенд")
root = Path(__file__).resolve().parents[1]
env = dict(line.split("=", 1) for line in (root / ".env").read_text().splitlines()
           if "=" in line and not line.startswith("#"))
login = {"username": env["ADMIN_USERNAME"], "password": env["ADMIN_PASSWORD"]}
isu = str(900000 + secrets.randbelow(100000))
name = "Проверочный " + "".join(secrets.choice("абвгдежзиклмнопрстуф") for _ in range(10)).capitalize()
marker = "Сквозная проверка " + isu
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_BIN", "/usr/bin/chromium"), headless=True)
    context = browser.new_context(accept_downloads=True)
    page = context.new_page()
    errors = []
    methods = []
    def record(ws):
        if ws.url.endswith("/realtime/ws"):
            def frame_sent(data):
                if isinstance(data, str):
                    frame = json.loads(data)
                    if frame.get("type") == "request":
                        methods.append(frame["method"])
            ws.on("framesent", frame_sent)
    page.on("websocket", record)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "/students/new")
    page.locator("#username").fill(login["username"])
    page.locator("#password").fill(login["password"])
    page.get_by_role("button", name="Войти").click()
    page.wait_for_url("**/students/new")
    request = context.request
    token = request.post(base + "/api/auth/login", data=login).json()["access_token"]
    headers = {"Authorization": "Bearer " + token}
    api = base + "/api/requests/" + isu
    assert request.get(api, headers=headers).status == 404, "Случайный ИСУ занят"
    journal = context.new_page()
    journal.on("websocket", record)
    journal.goto(base + "/audit")
    journal.locator(".connection-online").wait_for(state="attached")
    journal.locator("#audit-isu_id").fill(isu)
    journal.get_by_role("button", name="Найти").click()
    expect(journal.get_by_text("Записей нет.", exact=True)).to_be_visible()
    journal.locator(".connection-online").wait_for(state="attached")
    try:
        page.locator(".connection-online").wait_for(state="attached")
        for field, value in {"isu_id": isu, "full_name": name, "group": "M3301", "room": "1205",
                             "check_in": "2026-01-15", "notes": marker}.items():
            page.locator("#" + field).fill(value)
        page.locator("#dormitory").select_option("sg")
        page.locator("#student-form button[type=submit]").click()
        page.wait_for_url("**/students/" + isu)
        expect(journal.get_by_role("row").filter(has_text=isu).filter(has_text="Добавлен")).to_have_count(1)
        dossier = context.new_page()
        editor = context.new_page()
        for tab, path in [(dossier, "/students/" + isu), (editor, "/students/" + isu + "/edit")]:
            tab.on("websocket", record)
            tab.goto(base + path)
            tab.locator(".connection-online").wait_for(state="attached")
        editor.locator("#room").fill("1207")
        page.get_by_role("link", name="Изменить").first.click()
        page.locator("#room").fill("1206")
        page.locator("#student-form button[type=submit]").click()
        page.wait_for_url("**/students/" + isu)
        assert request.get(api, headers=headers).json()["room"] == "1206"
        dossier.get_by_role("button", name="Обновить", exact=True).click()
        expect(dossier.get_by_text("1206", exact=True).first).to_be_visible()
        editor.get_by_role("button", name="Загрузить новые данные", exact=False).click()
        expect(editor.locator("#room")).to_have_value("1206")
        dossier.close()
        editor.close()

        page.goto(base + "/students")
        page.locator("#filter-full_name").fill(name.swapcase())
        page.wait_for_url("**/students?full_name=*")
        expect(page.get_by_text("всего студентов: 1", exact=False)).to_be_visible()
        with page.expect_download() as downloaded:
            page.get_by_role("button", name="Экспорт CSV").click()
        raw = Path(downloaded.value.path()).read_bytes()
        rows = list(csv.DictReader(StringIO(raw.decode("utf-8-sig")), delimiter=";"))
        assert [row["isu_id"] for row in rows] == [isu]
        page.goto(base + "/students/import")
        page.locator(".connection-online").wait_for(state="attached")
        while page.get_by_role("button", name="Новый импорт").is_visible():
            page.get_by_role("button", name="Новый импорт").click()
        page.locator("#import-file").set_input_files({"name":"check.csv", "mimeType":"text/csv", "buffer":raw})
        page.get_by_role("button", name="Импортировать", exact=True).click()
        expect(page.get_by_text("Импорт завершён", exact=False).first).to_be_visible(timeout=20000)
        assert request.get(api, headers=headers).json()["notes"] == marker

        page.goto(base + "/students/" + isu)
        page.locator(".connection-online").wait_for(state="attached")
        page.get_by_role("button", name="Удалить", exact=True).first.click()
        page.get_by_role("button", name="Да", exact=True).click()
        page.wait_for_url("**/students")
        assert request.get(api, headers=headers).status == 404
        expect(journal.get_by_role("row").filter(has_text=isu)).to_have_count(3, timeout=15000)
        expected = {"audit.list", "students.list", "student.get", "student.create", "student.update", "student.delete", "export.start", "import.start"}
        assert expected.issubset(methods), expected.difference(methods)
        assert not errors, errors
    finally:
        remaining = request.get(api, headers=headers)
        if remaining.ok and remaining.json().get("notes") == marker:
            assert request.delete(api, headers=headers).ok
    browser.close()
print("OK: создание, правка, поиск русского ФИО, CSV в обе стороны, удаление и три события во второй вкладке.")
