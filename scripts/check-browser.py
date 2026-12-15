"""Проверка поиска по рабочему индексу барахолки. Для запуска нужен настроенный локальный стенд."""

import argparse
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("--screenshots", type=Path, help="Сохранить снимки площади, журнала и ответа")
parser.add_argument("--browser", choices=("chromium","firefox"), default="chromium")
parser.add_argument("--cycles", type=int, default=20)
args = parser.parse_args()
base = "http://127.0.0.1:18770"
root = Path(__file__).resolve().parents[1]
env = dict(line.split("=", 1) for line in (root / ".env").read_text().splitlines()
           if "=" in line and not line.startswith("#"))
if args.screenshots:
    args.screenshots.mkdir(parents=True, exist_ok=True)

def capture(page, name, **options):
    if args.screenshots:
        page.screenshot(path=str(args.screenshots / name), **options)

with sync_playwright() as pw:
    browser = (pw.firefox.launch(executable_path=os.environ.get("FIREFOX_BIN", pw.firefox.executable_path),
                                 firefox_user_prefs={"webgl.force-enabled": True}) if args.browser == "firefox" else pw.chromium.launch(
        executable_path=os.environ.get("CHROMIUM_BIN", "/usr/bin/chromium"),
        headless=True,
        args=[
            "--no-sandbox",
            "--use-gl=angle",
            "--use-angle=" + os.environ.get("CHROMIUM_ANGLE", "swiftshader"),
            "--enable-unsafe-swiftshader",
        ],
    ))
    page = browser.new_page(viewport={"width": 1280, "height": 800}, locale="ru-RU")
    page.add_init_script("""
        if (window !== parent) {
            const scenes = [];
            window.__THREE_DEVTOOLS__ = new EventTarget();
            __THREE_DEVTOOLS__.addEventListener('observe', ({detail}) => {
                if (detail.isScene) scenes.push(detail);
            });
            window.residentNames = () => scenes.flatMap(scene =>
                scene.children.filter(actor => actor.name === 'villager')
                    .map(actor => actor.userData.displayName));
            window.residentPositions = () => scenes.flatMap(scene =>
                scene.children.filter(actor => actor.name === 'villager')
                    .map(({position}) => [position.x, position.z]));
        }
        if (window !== parent) addEventListener('message', event => {
            if (event.source === parent && event.origin === location.origin && event.data?.type === 'lab.state')
                window.lastLabState = event.data;
        });
    """)
    page.set_default_timeout(25000)
    failures = []
    page.on("pageerror", lambda e: failures.append(str(e)))
    sockets = []
    page.on("websocket", lambda ws: sockets.append(ws.url))
    page.goto(base + "/rag")
    page.locator("#username").fill(env["ADMIN_USERNAME"])
    page.locator("#password").fill(env["ADMIN_PASSWORD"])
    page.get_by_role("button", name="Войти").click()
    page.wait_for_url("**/rag")
    page.wait_for_load_state("networkidle")
    frame = page.frame_locator('iframe[title="Игровой мир AgentCraft"]')
    world = frame.locator("#world")
    world.wait_for()
    game = page.frame(url=base + "/agentcraft/index.html")
    game.wait_for_function("window.lastLabState?.admin && window.lastLabState.active")
    page.get_by_text("Загружаю мир…", exact=True).wait_for(state="hidden", timeout=90000)
    page.get_by_text("Поиск готов", exact=True).first.wait_for()
    initial = game.evaluate("residentPositions()")
    assert game.evaluate("residentNames()") == ["Ярослав", "Евгений", "Игорь"]
    assert len(initial) == 3, initial
    game.wait_for_function("""initial => residentPositions().every(([x,z], i) =>
        Math.hypot(x-initial[i][0], z-initial[i][1]) > .12)""", arg=initial, timeout=45000)
    assert frame.locator("#bar > *").count() == 9
    assert frame.locator("#bar button").count() == 1
    frame.locator("#hud").wait_for(timeout=15000)
    frame.locator("#menuKey").click()
    frame.get_by_role("button", name="Управление", exact=True).click()
    frame.get_by_role("button", name="Назад", exact=True).click()
    frame.get_by_role("button", name="Вернуться в игру").click()
    game.evaluate("document.pointerLockElement && document.exitPointerLock()")
    frame.locator("#world").focus()
    capture(page, "01-village.png")
    world.click()
    if not page.get_by_role("dialog").is_visible():
        page.keyboard.press("e")
    page.get_by_role("dialog").wait_for()
    page.get_by_text("Текстовых сообщений / фрагментов", exact=True).wait_for()
    capture(page, "02-index.png")
    with page.expect_file_chooser():
        page.get_by_role("button", name="Открыть сундук", exact=False).click()
    expect(page.get_by_role("button", name="Построить индекс")).to_be_enabled()
    page.get_by_role("button", name="Закрыть книгу").click()
    game.wait_for_function("!lastLabState.open && document.activeElement === document.querySelector('#world')")
    q = page.locator("textarea")
    for cycle in range(args.cycles):
        page.keyboard.down("w")
        page.keyboard.press("b")
        q.wait_for()
        page.keyboard.up("w")
        q.fill("Поиск " + str(cycle + 1))
        page.keyboard.press("Escape")
        game.wait_for_function("!lastLabState.open && document.activeElement === document.querySelector('#world')")
    world.click(button="right")
    q.wait_for()
    question = "Сколько стоит фильтр-кувшин из объявления с микроволновкой и чайником Bosch?"
    q.fill(question)
    page.get_by_role("button", name="С ценой в ₽", exact=True).click()
    game.wait_for_function("window.lastLabState.open && window.lastLabState.filters.price")
    page.get_by_role("button", name="Спросить").click()
    page.get_by_text("ID 27666", exact=False).wait_for(timeout=150000)
    assert "300" in page.locator(".v-answer").inner_text()
    capture(page, "03-answer.png", mask=[page.locator("article strong")])
    page.get_by_role("button", name="За 30 дней", exact=True).click()
    expect(page.get_by_role("button", name="Искать снова")).to_be_visible()
    page.keyboard.press("Escape")
    page.get_by_role("button", name="▤　Книга", exact=False).click()
    assert q.input_value() == question
    page.get_by_role("button", name="Сбросить", exact=True).click()
    game.wait_for_function("!lastLabState.filters.price && !lastLabState.filters.recent")
    page.get_by_text("Уточнить поиск", exact=True).click()
    page.get_by_label("Вид объявления").select_option("sale")
    page.get_by_label("От, ₽").fill("800")
    page.get_by_label("До, ₽").fill("800")
    page.get_by_role("button", name="Цена снижена").click()
    page.get_by_role("button", name="Скрыть проданное").click()
    q.fill("Какова последняя цена чайника Polaris Brilliant Collection?")
    page.locator("form .v-primary").click()
    page.get_by_text("ID 23819", exact=False).wait_for(timeout=150000)
    expect(page.get_by_text("ID 22791", exact=False)).to_be_visible()
    assert "800" in page.locator(".v-answer").inner_text()
    page.get_by_role("button", name="Сбросить", exact=True).click()
    expect(page.get_by_label("От, ₽")).to_have_value("")
    expect(page.get_by_label("Вид объявления")).to_have_value("")
    page.get_by_role("button", name="С ценой в ₽", exact=True).click()
    q.fill("Цена велосипеда Stern Energy 2.0 с рамой 18 в объявлении от 11.09.2024?")
    page.locator("form .v-primary").click()
    page.get_by_text("ID 32060", exact=False).wait_for(timeout=150000)
    quote = page.locator(".v-sources blockquote").first.inner_text()
    assert "stern energy 2.0" in quote.lower() and "12000 рублей" in quote and len(quote) > 900
    assert "12000" in page.locator(".v-answer").inner_text()
    page.keyboard.press("Escape")
    expect(page.get_by_role("button", name="▤　Книга", exact=False)).to_be_focused()
    game.wait_for_function("!lastLabState.open")
    # During the movement cycles the player can walk out of reach of the desk.
    page.get_by_role("button", name="Архивариус", exact=False).click()
    page.get_by_text("Текстовых сообщений / фрагментов", exact=True).wait_for()
    page.keyboard.press("Escape")
    page.get_by_role("link", name="К проекту", exact=False).click()
    page.wait_for_url("**/students")
    page.get_by_role("link", name="Барахолка", exact=True).click()
    page.wait_for_url("**/rag")
    expect(page.frame_locator('iframe[title="Игровой мир AgentCraft"]').locator("#world")).to_be_visible()
    assert sockets == [base.replace("http://", "ws://") + "/realtime/ws"], sockets
    assert not failures, failures
    browser.close()
    print(f"OK: {args.browser}, {args.cycles} циклов книги, три жителя, журнал, рычаги, WebSocket, ответы 27666 и 22791, полный текст 32060.")
