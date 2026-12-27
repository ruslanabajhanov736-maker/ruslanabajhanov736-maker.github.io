"""Deterministic, local order workflow. No network or bot credentials."""
import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from contextlib import contextmanager

# Published INFO Studio price list, checked 2026-12-27.
SERVICES = {
    "card": ("Карточки маркетплейсов", 800, "Карточки"),
    "visit": ("Сайт-визитка", 3000, "Сайт"),
    "landing": ("Лендинг", 6000, "Сайт"),
    "business": ("Сайт для бизнеса (3–5 страниц)", 12000, "Сайт"),
    "shop": ("Интернет-магазин", 20000, "Сайт"),
    "bot": ("Telegram-бот для заявок", 4000, "Telegram-бот"),
    "ai": ("Telegram-бот с ИИ", 7000, "Telegram-бот"),
    "integration": ("Telegram-бот с интеграцией", 12000, "Telegram-бот"),
    "assistant": ("Личный ИИ-ассистент", None, "ИИ-ассистент"),
    "manager": ("Консультация менеджера", None, "Другое"),
}
TERMS = ("Цены за разработку и запуск; домен, хостинг и платные сервисы при "
         "необходимости отдельно. Онлайн-оплата магазина — отдельно. "
         "Итоговые цену, срок и условия подтверждает менеджер.")
SERVICE_SCOPE = ("Сайт-визитка: одна страница, контакты, кнопка связи, мобильная версия и публикация. "
                 "Лендинг: преимущества, примеры, FAQ и форма заявки. "
                 "Сайт для бизнеса: 3–5 страниц, навигация, мобильная версия, заявки, базовые SEO-настройки и публикация. "
                 "Магазин: каталог, карточки, корзина и отправка заказа. "
                 "Бот для заявок: меню, анкета и уведомление владельцу. "
                 "ИИ-консультант отвечает на вопросы по услугам и уточняет задачу. "
                 "Интеграции и личный ИИ-ассистент согласуются отдельно.")
QUESTIONS = {
    "task": "Расскажите коротко, какую задачу должен решить проект.",
    "quantity": "Сколько карточек товаров нужно? Введите число.",
    "market": "Для какого маркетплейса нужны карточки?",
    "budget": "Какой ориентировочный бюджет? Можно написать «не знаю».",
    "deadline": "К какому сроку нужен результат? Можно написать «не знаю».",
}
def now():
    return datetime.now(timezone.utc).isoformat()
def estimate(service, quantity=1):
    price = SERVICES[service][1]
    if price is None:
        return None
    if service == "card":
        return price * quantity * (80 if quantity >= 3 else 100) // 100
    return price

def price_text():
    return "\n".join(f"• {v[0]} — " + (f"от {v[1]:,} ₽".replace(",", " ") if v[1] else "по смете") for k,v in SERVICES.items() if k != "manager") + "\nСкидка 20% на все карточки при заказе от 3.\n" + TERMS

def next_step(d):
    if not d.get("service"):
        return "service"
    fields = ["task"]
    if d["service"] == "card":
        fields += ["quantity", "market"]
    if d["service"] != "manager":
        fields += ["budget", "deadline"]
    return next((f for f in fields if f not in d), "review")

def brief(d):
    if next_step(d) != "review":
        raise ValueError("incomplete")
    name = SERVICES[d["service"]][0]
    amount = estimate(d["service"], d.get("quantity", 1))
    value = f"Услуга: {name}\nЗадача: {d['task']}"
    if d["service"] == "card":
        value += f"\nКоличество: {d['quantity']}\nМаркетплейс: {d['market']}"
    if d["service"] != "manager":
        value += f"\nБюджет: {d['budget']}\nЖелаемый срок: {d['deadline']}"
    value += f"\nФайлов: {len(d.get('files', []))}"
    value += ("\nПредварительная стоимость: по смете" if amount is None else
              f"\nПредварительная стоимость: от {amount:,} ₽".replace(",", " "))
    return value + "\n" + TERMS

class Store:
    def __init__(self, path):
        self.path = str(path)
        with self.db() as c:
            c.executescript("""
            CREATE TABLE IF NOT EXISTS drafts(uid INTEGER PRIMARY KEY, payload TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, uid INTEGER NOT NULL,
                payload TEXT NOT NULL, created TEXT NOT NULL, manager_message INTEGER,
                attachments_sent INTEGER NOT NULL DEFAULT 0, notion_id TEXT,
                taken_by INTEGER, smm_state TEXT);
            """)
            columns = {row[1] for row in c.execute("PRAGMA table_info(orders)")}
            if "smm_state" not in columns:
                c.execute("ALTER TABLE orders ADD COLUMN smm_state TEXT")
        try:
            os.chmod(self.path, 0o600)
        except OSError:
            pass
    @contextmanager
    def db(self):
        c = sqlite3.connect(self.path, timeout=15)
        c.row_factory = sqlite3.Row
        try:
            with c:
                yield c
        finally:
            c.close()
    def draft(self, uid):
        with self.db() as c:
            row = c.execute("SELECT payload FROM drafts WHERE uid=?", (uid,)).fetchone()
            return json.loads(row[0]) if row else None
    def _write(self, c, uid, d):
        c.execute("INSERT INTO drafts VALUES (?,?) ON CONFLICT(uid) DO UPDATE SET payload=excluded.payload",
                  (uid, json.dumps(d, ensure_ascii=False)))
    def start(self, uid, service=None):
        if service is not None and service not in SERVICES:
            raise ValueError("unknown service")
        d = {"id": "T-" + uuid.uuid4().hex[:16], "revision": 0, "files": []}
        if service:
            d["service"] = service
        with self.db() as c:
            self._write(c, uid, d)
        return d
    def choose(self, uid, service):
        if service not in SERVICES:
            raise ValueError("unknown service")
        d = self.draft(uid) or self.start(uid)
        if d.get("service") and d["service"] != service:
            # Preserve only task and files when changing type.
            d = {k:v for k,v in d.items() if k in ("id","revision","task","files")}
        d["service"] = service
        return self.save(uid, d)
    def save(self, uid, d):
        d["revision"] += 1
        with self.db() as c:
            self._write(c, uid, d)
        return d
    def answer(self, uid, text):
        d = self.draft(uid)
        if not d:
            raise ValueError("Нет активного черновика.")
        step = next_step(d)
        if step not in QUESTIONS:
            raise ValueError("Выберите услугу или подтвердите заказ кнопкой.")
        value = text.strip()
        limit = 1500 if step == "task" else 200
        if not value or len(value) > limit:
            raise ValueError(f"Напишите от 1 до {limit} символов.")
        if step == "quantity":
            if not value.isascii() or not value.isdecimal() or not 1 <= int(value) <= 10000:
                raise ValueError("Нужно целое число от 1 до 10000.")
            value = int(value)
        d[step] = value
        return self.save(uid, d)
    def attach(self, uid, kind, file_id, unique_id, caption=""):
        d = self.draft(uid) or self.start(uid)
        if len(d["files"]) >= 20:
            raise ValueError("Не больше 20 файлов на один черновик.")
        if not any(f["unique_id"] == unique_id for f in d["files"]):
            d["files"].append({"kind":kind,"file_id":file_id,"unique_id":unique_id,
                               "caption":caption[:500]})
            self.save(uid,d)
        return d
    def confirm(self, uid, order_id, revision, username=None):
        # One transaction means duplicate callbacks/restarts cannot create a second order.
        with self.db() as c:
            c.execute("BEGIN IMMEDIATE")
            existing = c.execute("SELECT uid FROM orders WHERE id=?", (order_id,)).fetchone()
            if existing:
                if existing["uid"] != uid:
                    raise ValueError("Чужая заявка.")
                return order_id, False
            row = c.execute("SELECT payload FROM drafts WHERE uid=?", (uid,)).fetchone()
            d = json.loads(row[0]) if row else None
            if not d or d["id"] != order_id or d["revision"] != revision or next_step(d) != "review":
                raise ValueError("Черновик изменился. Откройте /resume и подтвердите актуальную версию.")
            d["username"] = username or ""
            c.execute("INSERT INTO orders(id,uid,payload,created) VALUES (?,?,?,?)",
                      (order_id,uid,json.dumps(d,ensure_ascii=False),now()))
            c.execute("DELETE FROM drafts WHERE uid=?", (uid,))
            return order_id, True
    def pending(self, crm_enabled, smm_enabled=False):
        with self.db() as c:
            return [dict(row) for row in c.execute(
                "SELECT * FROM orders WHERE manager_message IS NULL OR attachments_sent < json_array_length(payload,'$.files')"
                + (" OR notion_id IS NULL" if crm_enabled else "") + (" OR smm_state IS NULL" if smm_enabled else "") + " ORDER BY created")]
    def mark(self, id, field, value):
        if field not in ("manager_message","attachments_sent","notion_id","smm_state"):
            raise ValueError("unknown field")
        with self.db() as c:
            c.execute(f"UPDATE orders SET {field}=? WHERE id=?", (value,id))
    def order(self, id):
        with self.db() as c:
            row = c.execute("SELECT * FROM orders WHERE id=?", (id,)).fetchone()
            return dict(row) if row else None
    def take(self, id, manager):
        with self.db() as c:
            return c.execute("UPDATE orders SET taken_by=? WHERE id=? AND taken_by IS NULL", (manager,id)).rowcount == 1

def notion_payload(order, data_source):
    """Only non-identifying summary. No chat ID, handle, free text, files or contact."""
    d = json.loads(order["payload"])
    return {"parent":{"type":"data_source_id","data_source_id":data_source},
            "properties":{
                "Заказ / клиент":{"title":[{"text":{"content":order["id"]}}]},
                "Этап":{"status":{"name":"Новая заявка"}},
                "Услуга":{"multi_select":[{"name":SERVICES[d["service"]][2]}]},
                "Канал":{"select":{"name":"Telegram"}},
                "Следующий шаг":{"rich_text":[{"text":{"content":"Проверить заявку в закрытом чате менеджеров"}}]},
                "Дата заявки":{"date":{"start":order["created"][:10]}},
                "Оплата":{"select":{"name":"Не согласована"}},
            }}
