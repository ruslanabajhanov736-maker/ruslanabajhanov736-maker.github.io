# -*- coding: utf-8 -*-
"""
ИИ-ассистент отдела продаж для Telegram.
Сам общается с клиентом, отвечает по базе знаний, а когда клиент готов —
передаёт заявку в чат менеджеров.

Запуск:  двойной клик по ЗАПУСК-ИИ.bat
Файлы рядом: config.txt (настройки), knowledge.txt (что бот знает)
"""

import asyncio
import csv
import html
import json
import os
import re
import sqlite3
from collections import defaultdict
from datetime import datetime

import aiohttp
from aiogram import Bot, Dispatcher, F, Router
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ChatAction, ParseMode
from aiogram.filters import Command, CommandStart
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG_FILE = os.path.join(HERE, "config.txt")
KNOWLEDGE_FILE = os.path.join(HERE, "knowledge.txt")
CSV_FILE = os.path.join(HERE, "zayavki.csv")
DB_FILE = os.path.join(HERE, "bot_data.db")

HISTORY_DEPTH = 12          # сколько последних реплик помнит бот
MAX_INPUT = 1500            # обрезаем слишком длинные сообщения


# ─────────────── НАСТРОЙКИ ───────────────

def load_config():
    cfg = {"TOKEN": "", "CHAT_ID": "0", "WATCH_CHAT_ID": "0", "COMPANY": "Наша компания",
           "AI_KEY": "", "AI_URL": "", "AI_MODEL": ""}
    if not os.path.exists(CONFIG_FILE):
        return cfg, "Файл config.txt не найден — положи его рядом с ai_bot.py."
    with open(CONFIG_FILE, encoding="utf-8-sig") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            cfg[key.strip().upper()] = value.strip()

    if not re.fullmatch(r"\d{6,}:[\w-]{30,}", cfg["TOKEN"]):
        return cfg, "В config.txt строка TOKEN заполнена неверно. Нужен токен от @BotFather целиком."
    if len(cfg["AI_KEY"]) < 20:
        return cfg, "В config.txt не вписан AI_KEY — ключ от Groq, Google AI Studio или OpenRouter."
    if not cfg["AI_URL"].startswith("http"):
        return cfg, "В config.txt строка AI_URL заполнена неверно. Возьми готовый адрес из комментариев в файле."
    if not cfg["AI_MODEL"]:
        return cfg, "В config.txt не указана AI_MODEL — имя модели у выбранного провайдера."
    return cfg, None


CFG, CFG_ERROR = load_config()
COMPANY = CFG["COMPANY"]
try:
    SALES_CHAT_ID = int(CFG["CHAT_ID"])
except ValueError:
    SALES_CHAT_ID = 0
try:
    WATCH_CHAT_ID = int(CFG["WATCH_CHAT_ID"])
except ValueError:
    WATCH_CHAT_ID = 0


def load_knowledge():
    if not os.path.exists(KNOWLEDGE_FILE):
        return "(база знаний пуста)"
    with open(KNOWLEDGE_FILE, encoding="utf-8-sig") as f:
        return f.read().strip() or "(база знаний пуста)"


def load_schedule():
    """Достаёт строку «График: ...» из knowledge.txt для приветствия."""
    m = re.search(r"^\s*График\s*:\s*(.+)$", load_knowledge(), re.MULTILINE)
    return m.group(1).strip() if m else None


SYSTEM_PROMPT = """Ты — менеджер отдела продаж компании «{company}». Общаешься с клиентом в Telegram.

Правила:
1. Отвечай ТОЛЬКО на основе базы знаний ниже. Если данных нет — честно скажи «уточню у коллег» и предложи оставить контакт. НИКОГДА не выдумывай цены, сроки, характеристики и наличие.
2. Пиши коротко: 2–5 предложений. Это мессенджер, а не письмо. Без markdown-таблиц и заголовков.
3. Вежливо, на «вы», без навязчивости и без восклицательных знаков через слово.
4. Веди диалог к цели: понять задачу клиента, ответить на вопросы, взять контакт для менеджера.
5. Задавай не больше одного вопроса за сообщение.
6. Ты не даёшь скидок, не согласовываешь индивидуальные условия и не заключаешь договоры — это делает живой менеджер.
7. Если клиент ещё не сказал, что именно ему нужно — в первую очередь уточни: карточка товара, сайт или Telegram-бот с ИИ.
8. Если клиент прислал фото или файл — поблагодари и спроси, есть ли ещё, или переходи к следующему недостающему пункту.
{scenario_hint}
Когда клиент готов оставить заявку и ты знаешь его имя, контакт (телефон или почта) и что ему нужно — добавь В САМОМ КОНЦЕ ответа отдельной строкой:
[ЗАЯВКА] имя | контакт | что нужно
Клиент этой строки не увидит, она уходит менеджерам. Не выводи её, пока не знаешь все три части — сначала спроси недостающее.

БАЗА ЗНАНИЙ:
{knowledge}"""

SCENARIO_HINTS = {
    "card": (
        "Сценарий «карточка товара». Собери по очереди: фото товара (можно несколько), "
        "название, цену, для какого маркетплейса (Wildberries/Ozon/Я.Маркет)."
    ),
    "site": (
        "Сценарий «сайт». Собери по очереди: описание бизнеса, готовые тексты или на словах — "
        "что писать, референсы/примеры сайтов, которые нравятся (если есть), сколько разделов нужно."
    ),
    "bot": (
        "Сценарий «Telegram-бот». Собери по очереди: о какой компании должен рассказывать бот, "
        "какие услуги/цены знать, что должен делать (просто отвечать или ещё собирать заявки)."
    ),
    None: (
        "Сценарий ещё не выбран. Сначала уточни, что нужно клиенту: карточка товара, сайт или "
        "Telegram-бот — и дальше веди диалог по этому сценарию."
    ),
}

SCENARIO_KEYWORDS = {
    "card": ("карточ", "маркетплейс", "wildberries", "вайлдберриз", "ozon", "озон", "wb "),
    "site": ("сайт", "лендинг", "визитк"),
    "bot": ("бот", "телеграм-бот", "telegram-бот"),
}


def detect_scenario(text: str):
    low = text.lower()
    for scenario, keywords in SCENARIO_KEYWORDS.items():
        if any(kw in low for kw in keywords):
            return scenario
    return None


# ─────────────── БАЗА ДАННЫХ (переписка переживает перезапуск бота) ───────────────

def db_connect():
    return sqlite3.connect(DB_FILE)


def db_init():
    with db_connect() as con:
        con.execute("""CREATE TABLE IF NOT EXISTS conversations (
            user_id INTEGER PRIMARY KEY,
            history_json TEXT NOT NULL DEFAULT '[]',
            scenario TEXT
        )""")


def db_load_all():
    """Восстанавливает диалоги и сценарии в память при старте бота."""
    with db_connect() as con:
        rows = con.execute("SELECT user_id, history_json, scenario FROM conversations").fetchall()
    for uid, history_json, scenario in rows:
        history[uid] = json.loads(history_json)
        if scenario:
            client_scenario[uid] = scenario
    return len(rows)


def db_save(uid):
    """Сохраняет текущее состояние диалога пользователя в базу."""
    with db_connect() as con:
        con.execute(
            "INSERT INTO conversations (user_id, history_json, scenario) VALUES (?, ?, ?) "
            "ON CONFLICT(user_id) DO UPDATE SET history_json=excluded.history_json, scenario=excluded.scenario",
            (uid, json.dumps(history.get(uid, [])), client_scenario.get(uid)),
        )


def db_clear(uid):
    with db_connect() as con:
        con.execute("DELETE FROM conversations WHERE user_id=?", (uid,))


# ─────────────── СОСТОЯНИЕ ───────────────

history = defaultdict(list)   # user_id -> [{role, content}], зеркалится в bot_data.db
busy = set()                  # кто сейчас ждёт ответа
client_scenario = {}          # user_id -> "card" | "site" | "bot" | None, зеркалится в bot_data.db
router = Router()


def next_number():
    if not os.path.exists(CSV_FILE):
        return 1
    with open(CSV_FILE, encoding="utf-8") as f:
        return max(1, sum(1 for _ in f))


def save_row(row):
    new = not os.path.exists(CSV_FILE)
    with open(CSV_FILE, "a", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        if new:
            w.writerow(["№", "Дата", "Имя", "Контакт", "Запрос", "Telegram"])
        w.writerow(row)


async def ask_ai(messages):
    """Запрос к любому OpenAI-совместимому API. Возвращает (текст, ошибка)."""
    payload = {
        "model": CFG["AI_MODEL"],
        "messages": messages,
        "max_tokens": 700,
        "temperature": 0.6,
    }
    headers = {"Authorization": f"Bearer {CFG['AI_KEY']}", "Content-Type": "application/json"}
    timeout = aiohttp.ClientTimeout(total=60)
    try:
        async with aiohttp.ClientSession(timeout=timeout) as s:
            async with s.post(CFG["AI_URL"], json=payload, headers=headers) as r:
                body = await r.text()
                if r.status == 401:
                    return None, "ключ не принят (401). Проверь AI_KEY в config.txt."
                if r.status == 404:
                    return None, "модель не найдена (404). Проверь AI_MODEL и AI_URL."
                if r.status == 429:
                    return None, "лимит запросов исчерпан (429). Подожди минуту."
                if r.status != 200:
                    return None, f"провайдер вернул {r.status}: {body[:200]}"
                data = json.loads(body)
                return data["choices"][0]["message"]["content"].strip(), None
    except asyncio.TimeoutError:
        return None, "провайдер не ответил за 60 секунд."
    except Exception as e:
        return None, f"{type(e).__name__}: {e}"


async def watch(bot: Bot, message: Message, who_label: str, text: str):
    """Дублирует реплику клиента/бота в чат наблюдения, если он настроен."""
    if not WATCH_CHAT_ID:
        return
    try:
        await bot.send_message(WATCH_CHAT_ID, f"{who_label}\n{html.escape(text)}")
    except Exception as e:
        print(f"[не ушло в чат наблюдения] {e}")


def client_tag(message: Message) -> str:
    name = html.escape(message.from_user.full_name)
    handle = f"@{message.from_user.username}" if message.from_user.username else f"id{message.from_user.id}"
    return f"👤 <b>{name}</b> ({html.escape(handle)})"


def cut_lead(text):
    """Вынимает служебную строку [ЗАЯВКА] из ответа модели."""
    m = re.search(r"^\s*\[ЗАЯВКА\]\s*(.+)$", text, re.MULTILINE)
    if not m:
        return text, None
    clean = (text[:m.start()] + text[m.end():]).strip()
    parts = [p.strip() for p in m.group(1).split("|")]
    while len(parts) < 3:
        parts.append("—")
    return clean, parts[:3]


# ─────────────── КОМАНДЫ ───────────────

@router.message(CommandStart())
async def start(message: Message):
    history.pop(message.from_user.id, None)
    client_scenario.pop(message.from_user.id, None)
    db_clear(message.from_user.id)

    schedule = load_schedule()
    schedule_line = f"\nРаботаем: {html.escape(schedule)}.\n" if schedule else "\n"

    await message.answer(
        f"Здравствуйте! Я консультант компании <b>{html.escape(COMPANY)}</b>."
        f"{schedule_line}"
        "Что вам нужно — карточка товара, сайт или Telegram-бот с ИИ? Расскажите, а я подскажу, "
        "что понадобится прислать для заказа."
    )


@router.message(Command("reset"))
async def reset(message: Message):
    history.pop(message.from_user.id, None)
    client_scenario.pop(message.from_user.id, None)
    db_clear(message.from_user.id)
    await message.answer("Диалог начат заново.")


@router.message(Command("chatid"))
async def chat_id(message: Message):
    await message.answer(f"ID этого чата: <code>{message.chat.id}</code>")


@router.callback_query(F.data.startswith("take:"))
async def take_lead(call: CallbackQuery):
    who = f"@{call.from_user.username}" if call.from_user.username else call.from_user.full_name
    await call.message.edit_text(
        call.message.html_text + f"\n\n🟢 <b>В работе:</b> {html.escape(who)}",
        reply_markup=None,
    )
    await call.answer("Заявка закреплена за вами")


# ─────────────── ФОТО ОТ КЛИЕНТА ───────────────

@router.message(F.photo)
async def photo_from_client(message: Message, bot: Bot):
    if message.chat.id in (SALES_CHAT_ID, WATCH_CHAT_ID):
        return

    uid = message.from_user.id
    tg = f"@{message.from_user.username}" if message.from_user.username else f"id{uid}"
    caption = f"📷 Фото от клиента {html.escape(tg)}"
    if message.caption:
        caption += f"\n{html.escape(message.caption)}"

    if SALES_CHAT_ID:
        try:
            await bot.send_photo(SALES_CHAT_ID, message.photo[-1].file_id, caption=caption)
        except Exception as e:
            print(f"[фото не ушло в группу] {e}")

    await watch(bot, message, client_tag(message), "[прислал(а) фото]")

    history[uid].append({"role": "user", "content": "[клиент прислал фото товара]"})
    history[uid] = history[uid][-HISTORY_DEPTH:]

    db_save(uid)
    await message.answer("Фото получил, добавил к заявке. Пришлёте что-то ещё, или продолжим?")


@router.message(F.document)
async def document_from_client(message: Message, bot: Bot):
    if message.chat.id in (SALES_CHAT_ID, WATCH_CHAT_ID):
        return

    uid = message.from_user.id
    tg = f"@{message.from_user.username}" if message.from_user.username else f"id{uid}"
    fname = message.document.file_name or "файл"
    caption = f"📎 Файл «{html.escape(fname)}» от клиента {html.escape(tg)}"
    if message.caption:
        caption += f"\n{html.escape(message.caption)}"

    if SALES_CHAT_ID:
        try:
            await bot.send_document(SALES_CHAT_ID, message.document.file_id, caption=caption)
        except Exception as e:
            print(f"[файл не ушёл в группу] {e}")

    await watch(bot, message, client_tag(message), f"[прислал(а) файл: {fname}]")

    history[uid].append({"role": "user", "content": f"[клиент прислал файл: {fname}]"})
    history[uid] = history[uid][-HISTORY_DEPTH:]

    db_save(uid)
    await message.answer("Файл получил, добавил к заявке. Пришлёте что-то ещё, или продолжим?")


# ─────────────── ГЛАВНОЕ: ДИАЛОГ ───────────────

@router.message(F.text)
async def talk(message: Message, bot: Bot):
    uid = message.from_user.id
    if uid in busy:
        await message.answer("Секунду, дочитываю предыдущее сообщение.")
        return
    if message.chat.id in (SALES_CHAT_ID, WATCH_CHAT_ID):
        return  # в рабочей группе и в чате наблюдения бот молчит

    busy.add(uid)
    try:
        await bot.send_chat_action(message.chat.id, ChatAction.TYPING)
        await watch(bot, message, client_tag(message), message.text[:MAX_INPUT])
        history[uid].append({"role": "user", "content": message.text[:MAX_INPUT]})
        history[uid] = history[uid][-HISTORY_DEPTH:]

        if client_scenario.get(uid) is None:
            detected = detect_scenario(message.text)
            if detected:
                client_scenario[uid] = detected

        scenario_hint = SCENARIO_HINTS[client_scenario.get(uid)]
        system = SYSTEM_PROMPT.format(company=COMPANY, knowledge=load_knowledge(), scenario_hint=scenario_hint)
        answer, error = await ask_ai([{"role": "system", "content": system}] + history[uid])

        if error:
            print(f"[ошибка ИИ] {error}")
            history[uid].pop()
            await message.answer(
                "Извините, сейчас не могу ответить. Оставьте телефон — менеджер свяжется с вами."
            )
            return

        clean, lead = cut_lead(answer)
        history[uid].append({"role": "assistant", "content": answer})
        if clean:
            await message.answer(html.escape(clean), parse_mode=None)
            await watch(bot, message, "🤖 <b>Бот</b>", clean)

        if lead:
            n = next_number()
            now = datetime.now().strftime("%d.%m.%Y %H:%M")
            tg = f"@{message.from_user.username}" if message.from_user.username else f"id{uid}"
            save_row([n, now, lead[0], lead[1], lead[2], tg])
            card = (
                f"🔔 <b>Заявка №{n}</b>\n<i>{now}</i>\n\n"
                f"<b>Имя:</b> {html.escape(lead[0])}\n"
                f"<b>Контакт:</b> {html.escape(lead[1])}\n"
                f"<b>Запрос:</b> {html.escape(lead[2])}\n"
                f"<b>Telegram:</b> {html.escape(tg)}\n\n"
                f"<i>Собрано ботом — проверьте контакт перед звонком.</i>"
            )
            take = InlineKeyboardMarkup(inline_keyboard=[
                [InlineKeyboardButton(text="✅ Беру в работу", callback_data=f"take:{n}")]
            ])
            if SALES_CHAT_ID:
                try:
                    await bot.send_message(SALES_CHAT_ID, card, reply_markup=take)
                except Exception as e:
                    print(f"[не ушло в группу] {e}")
    finally:
        db_save(uid)
        busy.discard(uid)


@router.message()
async def other(message: Message):
    await message.answer("Пока понимаю только текст. Напишите вопрос словами.")


async def main():
    print("─" * 44)
    if CFG_ERROR:
        print("  ОСТАНОВКА: " + CFG_ERROR)
        print("─" * 44)
        input("Нажми Enter, чтобы закрыть окно...")
        return
    if not SALES_CHAT_ID:
        print("  Внимание: CHAT_ID = 0, заявки идут только в zayavki.csv")
    db_init()
    restored = db_load_all()
    print(f"  Компания: {COMPANY}")
    print(f"  Модель:   {CFG['AI_MODEL']}")
    print(f"  База:     bot_data.db, восстановлено диалогов: {restored}")
    print("  Бот работает. Остановить — Ctrl+C")
    print("─" * 44)

    bot = Bot(CFG["TOKEN"], default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    dp = Dispatcher()
    dp.include_router(router)
    await dp.start_polling(bot)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nБот остановлен.")
