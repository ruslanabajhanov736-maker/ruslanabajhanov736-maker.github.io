"""INFO Studio Theo 2.0. Launch only on an approved test bot first."""
import asyncio
import html
import json
import logging
import os
import re
import sys
from collections import defaultdict
from pathlib import Path

import aiohttp
from aiogram import Bot, Dispatcher, F, Router
from aiogram.enums import ChatType
from aiogram.filters import Command, CommandStart
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message

from theo_core import Store, SERVICES, TERMS, SERVICE_SCOPE, QUESTIONS, next_step, brief, price_text, notion_payload

BASE = Path(__file__).resolve().parent
logger = logging.getLogger("theo")
router = Router()
locks = defaultdict(asyncio.Lock)
store = None
cfg = {}
NOTICE = ("Я Тео, ИИ-помощник INFO Studio. Можно оформить заказ без телефона: "
          "менеджер ответит в Telegram. Не присылайте пароли или платёжные данные. "
          "Подтверждённая заявка и приложенные файлы передаются менеджеру. "
          "В режиме консультации текст вопроса может обрабатываться ИИ-сервисом.")
def config():
    result = {}
    file = BASE / "config.txt"
    if file.exists():
        for line in file.read_text(encoding="utf-8-sig").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k,v = line.split("=",1)
                result[k.strip().upper()] = v.strip()
    for key in ("TOKEN","CHAT_ID","AI_KEY","AI_URL","AI_MODEL","NOTION_TOKEN","NOTION_DATA_SOURCE_ID","THEO_DB","THEO_LEGACY_DIR"):
        if key in os.environ:
            result[key] = os.environ[key]
    return result

def key(text,data):
    return InlineKeyboardButton(text=text,callback_data=data)
def keyboard(*rows):
    return InlineKeyboardMarkup(inline_keyboard=[list(x) for x in rows])
def menu():
    return keyboard([key("📝 Оформить заказ","menu:order")],
                    [key("💬 Задать вопрос","menu:ask"),key("💰 Цены","menu:prices")],
                    [key("👤 Позвать менеджера","menu:manager"),key("Продолжить","menu:resume")])
def services():
    return keyboard(*[[key(v[0],f"service:{k}")] for k,v in SERVICES.items() if k != "manager"])
async def show_step(m, d):
    step = next_step(d)
    if step == "service":
        await m.answer("Выберите услугу:",reply_markup=services())
    elif step == "review":
        await m.answer("Проверьте черновик. Только после подтверждения он попадёт менеджеру.\n\n"+brief(d),
                       reply_markup=keyboard([key("✅ Подтвердить",f"confirm:{d['id']}:{d['revision']}")],
                                             [key("✏️ Изменить ответы","menu:edit"),key("Продолжить позже","menu:later")]))
    else:
        await m.answer(QUESTIONS[step],reply_markup=keyboard([key("Позже","menu:later"),key("Менеджер","menu:manager")]) if step not in ("budget","deadline") else keyboard([key("Не знаю",f"skip:{d['id']}:{d['revision']}"),key("Позже","menu:later")],[key("Менеджер","menu:manager")]))

def private(obj):
    m = obj.message if isinstance(obj,CallbackQuery) else obj
    return m is not None and m.chat.type == ChatType.PRIVATE

@router.message(CommandStart())
async def start(m: Message):
    if not private(m):
        return
    async with locks[m.from_user.id]:
        await m.answer(NOTICE,reply_markup=menu())
        d = store.draft(m.from_user.id)
        if d:
            await m.answer("У вас есть сохранённый черновик. Нажмите «Продолжить».")
@router.message(Command("chatid"))
async def chatid(m:Message):
    # Needed for server setup. Only identifies current chat, no sensitive credentials.
    await m.answer(f"ID чата: {m.chat.id}")
@router.message(Command("resume"))
async def resume(m:Message):
    if not private(m): return
    async with locks[m.from_user.id]:
        d=store.draft(m.from_user.id)
        if d: await show_step(m,d)
        else: await m.answer("Нет черновика. Выберите действие.",reply_markup=menu())
@router.message(Command("prices"))
async def prices(m:Message):
    if private(m): await m.answer(price_text())
@router.message(Command("cancel"))
async def cancel_help(m:Message):
    if not private(m): return
    await m.answer("Черновик сохранён. Чтобы начать заново, нажмите кнопку:",
                   reply_markup=keyboard([key("Создать новый черновик","menu:restart")],[key("Продолжить старый","menu:resume")]))
@router.message(Command("menu"))
async def menu_command(m:Message):
    if private(m): await m.answer("Что хотите сделать?",reply_markup=menu())

@router.callback_query(F.data.startswith(("menu:","service:","confirm:","skip:")))
async def customer_callback(c:CallbackQuery):
    if not private(c):
        await c.answer("Откройте личный чат с ботом.",show_alert=True)
        return
    await c.answer()
    m=c.message
    uid=c.from_user.id
    async with locks[uid]:
        try:
            action, arg = c.data.split(":",1)
            d = store.draft(uid)
            if action == "service":
                if d and d.get("service") and d["service"] != arg:
                    await m.answer("Уже есть черновик другой услуги. Используйте «Изменить ответы» или /cancel.")
                    return
                await show_step(m,store.choose(uid,arg))
            elif action == "confirm":
                order, revision=arg.split(":",1)
                oid,new=store.confirm(uid,order,int(revision),c.from_user.username)
                # The durable DB insert precedes confirmation and delivery.
                await m.answer(f"Заявка {oid} {'сохранена' if new else 'уже сохранена'}. Менеджер проверит её в Telegram. Цена и срок пока не согласованы.",reply_markup=menu())
            elif action == "skip":
                oid,revision=arg.split(":",1)
                if not d or d["id"]!=oid or d["revision"]!=int(revision) or next_step(d) not in ("budget","deadline"):
                    await m.answer("Кнопка устарела. Нажмите /resume.")
                    return
                await show_step(m,store.answer(uid,"Не знаю"))
            elif arg == "prices":
                await m.answer(price_text())
            elif arg == "ask":
                await m.answer("Напишите вопрос о наших услугах. Не указывайте личные данные.",reply_markup=keyboard([key("Вернуться к заказу","menu:resume")]))
                # consultation mode applies only to next message and does not erase the order
                consulting.add(uid)
            elif arg == "later":
                consulting.add(uid)
                await m.answer("Черновик сохранён. Вернуться можно через /resume.",reply_markup=menu())
            elif arg == "resume":
                consulting.discard(uid)
                if d: await show_step(m,d)
                else: await show_step(m,store.start(uid))
            elif arg == "manager":
                consulting.discard(uid)
                if d and d.get("service") and d.get("service") != "manager":
                    await m.answer("Можно передать менеджеру текущие сведения вместо заполнения анкеты. Подтвердите выбор.",
                                   reply_markup=keyboard([key("Передать менеджеру","menu:handoff")],[key("Продолжить заказ","menu:resume")]))
                else: await show_step(m,store.choose(uid,"manager"))
            elif arg == "handoff":
                if d and d.get("service") and d.get("service") != "manager":
                    existing=d.get("task","Нужна консультация по заказу.")
                    details="\n".join(f"{QUESTIONS.get(k,k)} {d[k]}" for k in ("quantity","market","budget","deadline") if k in d)
                    d["task"]=(SERVICES[d["service"]][0]+": "+existing+("\n"+details if details else ""))[:1500]
                    store.save(uid,d)
                await show_step(m,store.choose(uid,"manager"))
            elif arg == "edit":
                if not d:
                    await m.answer("Нет черновика."); return
                # Preserve ID and files while letting the user redo answers.
                updated={k:v for k,v in d.items() if k in ("id","revision","files")}
                await show_step(m,store.save(uid,updated))
            elif arg == "restart":
                consulting.discard(uid)
                await show_step(m,store.start(uid))
            elif arg == "order":
                consulting.discard(uid)
                await show_step(m,d or store.start(uid))
        except (ValueError, KeyError) as e:
            await m.answer(str(e),reply_markup=menu())

consulting=set()
def redact(q):
    q=re.sub(r"[\w.+-]+@[\w.-]+\.[A-Za-zА-Яа-я]{2,}", "[контакт удалён]",q)
    return re.sub(r"(?<!\w)\+?\d[\d ()-]{8,}\d", "[контакт удалён]",q)
async def consult(q):
    # Deterministic authoritative prices, not an LLM quote.
    if any(w in q.lower() for w in ("цен","стоим","сколько","скид","прайс","рубл","₽")):
        return price_text()
    if not all(cfg.get(k) for k in ("AI_KEY","AI_URL","AI_MODEL")):
        return SERVICE_SCOPE+"\nДля индивидуальных вопросов выберите «Позвать менеджера»."
    url=cfg["AI_URL"]
    if not url.startswith("https://"):
        return "Консультация временно недоступна. Выберите «Позвать менеджера»."
    # No order history, contact info, files, chat ID or order actions are sent to the model.
    prompt=("Ты Тео, консультант INFO Studio. Отвечай вежливо, кратко, только по "
            "подтверждённым услугам и условиям. Не обещай сроков, платежей, скидок или оформления заказа; "
            "для заявки предложи нажать «Оформить заказ».\n"+price_text()+"\n"+SERVICE_SCOPE)
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20)) as s:
            async with s.post(url,headers={"Authorization":"Bearer "+cfg["AI_KEY"]},json={
                "model":cfg["AI_MODEL"],"messages":[{"role":"system","content":prompt},{"role":"user","content":redact(q[:1500])}],"max_tokens":300,"temperature":0.2}) as r:
                if r.status != 200: raise RuntimeError("AI unavailable")
                answer=(await r.json())["choices"][0]["message"]["content"].strip()
        # Do not let the model introduce arbitrary numeric quotes or commitments.
        if re.search(r"\d|₽|рубл|гарантир|подтверждаю заказ|заявка принята",answer,re.I):
            return "Точную стоимость и условия согласует менеджер.\n"+price_text()
        return answer[:2000] or "Выберите «Позвать менеджера»."
    except Exception:
        logger.warning("Consultation provider unavailable")
        return "ИИ-консультация временно недоступна. Оформление заявки работает: нажмите «Оформить заказ» или «Позвать менеджера»."

# Each chat is processed sequentially. Bursts of messages are queued by the lock,
# rather than discarded. The deterministic order path does not call the AI.
@router.message(Command("reply"))
async def manager_reply(m:Message,bot:Bot):
    # Manual human reply from the configured manager chat, not AI.
    if m.chat.id != int(cfg["CHAT_ID"]): return
    parts=m.text.split(maxsplit=2)
    if len(parts)!=3:
        await m.answer("Формат: /reply T-номер текст сообщения"); return
    order=store.order(parts[1])
    if not order:
        await m.answer("Заявка не найдена."); return
    try:
        await bot.send_message(order["uid"],"Менеджер INFO Studio:\n"+parts[2][:3500])
        await m.answer("Ответ отправлен клиенту.")
    except Exception:
        await m.answer("Не удалось доставить ответ. Проверьте доступность чата.")

@router.message(F.text)
async def text_message(m:Message):
    if not private(m): return
    uid=m.from_user.id
    async with locks[uid]:
        d=store.draft(uid)
        if uid in consulting:
            consulting.discard(uid)
            await m.answer(await consult(m.text),reply_markup=menu())
            return
        if d and next_step(d) in QUESTIONS:
            try: await show_step(m,store.answer(uid,m.text))
            except ValueError as e: await m.answer(str(e))
            return
        if d and next_step(d)=="review":
            addition=m.text.strip()
            combined=d["task"]+"\nДополнение: "+addition
            if len(combined)>1500:
                await m.answer("Дополнение слишком длинное. Отредактируйте черновик или передайте файл.")
            else:
                d["task"]=combined
                store.save(uid,d)
                await m.answer("Добавил уточнение. Подтвердите обновлённый черновик.")
            await show_step(m,d); return
        # A site prefilled brief or free-form purchase intent can initialize a draft.
        low=m.text.lower()
        if "хочу обсудить проект" in low or any(s in low for s in ("хочу заказать","нужен сайт","нужна карточка","нужен бот","нужны карточки")):
            d=d or store.start(uid)
            d["task"]=m.text[:1500]
            store.save(uid,d)
            await show_step(m,d)
        elif d:
            await show_step(m,d)
        else:
            await m.answer(await consult(m.text),reply_markup=menu())

@router.message(F.photo | F.document)
async def file_message(m:Message):
    if not private(m): return
    async with locks[m.from_user.id]:
        f=m.photo[-1] if m.photo else m.document
        try:
            d=store.attach(m.from_user.id,"photo" if m.photo else "document",f.file_id,f.file_unique_id,m.caption or "")
            await m.answer("Файл сохранён в черновике. Менеджер получит его после подтверждения.")
            await show_step(m,d)
        except ValueError as e: await m.answer(str(e))

@router.callback_query(F.data.startswith("take:"))
async def take(c:CallbackQuery):
    if not c.message or c.message.chat.id != int(cfg["CHAT_ID"]):
        await c.answer("Недоступно",show_alert=True); return
    if store.take(c.data[5:],c.from_user.id):
        await c.message.edit_reply_markup(reply_markup=None)
        await c.answer("Заявка в работе")
    else: await c.answer("Заявка уже принята")

async def notion_sync(session,order):
    headers={"Authorization":"Bearer "+cfg["NOTION_TOKEN"],"Notion-Version":"2025-09-03","Content-Type":"application/json"}
    ds=cfg["NOTION_DATA_SOURCE_ID"]
    async with session.post(f"https://api.notion.com/v1/data_sources/{ds}/query",headers=headers,json={
        "filter":{"property":"Заказ / клиент","title":{"equals":order["id"]}},"page_size":1}) as r:
        if r.status != 200: raise RuntimeError(f"CRM query {r.status}")
        found=(await r.json())["results"]
    if found: return found[0]["id"]
    async with session.post("https://api.notion.com/v1/pages",headers=headers,json=notion_payload(order,ds)) as r:
        if r.status not in (200,201): raise RuntimeError(f"CRM create {r.status}")
        return (await r.json())["id"]

async def deliver_once(bot,session,enabled,handoff=None):
    for order in store.pending(enabled, bool(handoff)):
        d=json.loads(order["payload"])
        try:
            if order["manager_message"] is None:
                uid=order["uid"]
                handle="@"+d["username"] if d.get("username") else "Telegram"
                message=await bot.send_message(int(cfg["CHAT_ID"]),
                    f"Новая заявка {order['id']}\n"+"<a href=\"tg://user?id="+str(uid)+"\">"+html.escape(handle)+"</a>\n\n"+html.escape(brief(d)),
                    parse_mode="HTML",reply_markup=keyboard([key("✅ Беру в работу","take:"+order["id"])]))
                store.mark(order["id"],"manager_message",message.message_id)
            order["manager_message"]=message.message_id
            for i,f in enumerate(d.get("files",[])[order["attachments_sent"]:],start=order["attachments_sent"]):
                sender=bot.send_photo if f["kind"]=="photo" else bot.send_document
                await sender(int(cfg["CHAT_ID"]),f["file_id"],caption=f"{order['id']} — {f['caption']}")
                store.mark(order["id"],"attachments_sent",i+1)
        except Exception:
            logger.warning("Manager delivery pending for %s",order["id"])
        # Preserve the established Anastasia/SMM handoff only when explicitly
        # configured on the production server. The old hook reports its own outcome.
        # Mark before calling: an uncertain external delivery must not auto-duplicate.
        if handoff and order["manager_message"] and order["smm_state"] is None:
            store.mark(order["id"],"smm_state","attempted")
            try:
                await handoff(bot,order["manager_message"],order["id"],brief(d))
            except Exception:
                store.mark(order["id"],"smm_state","needs_review")
                logger.warning("SMM handoff requires review for %s",order["id"])
        if enabled and order["notion_id"] is None:
            try:
                store.mark(order["id"],"notion_id",await notion_sync(session,order))
            except Exception:
                logger.warning("CRM delivery pending for %s",order["id"])

def legacy_handoff():
    path=cfg.get("THEO_LEGACY_DIR")
    if not path:
        return None
    directory=Path(path).expanduser().resolve()
    if not (directory/"anastasia_bot.py").is_file() or not (directory/"core.py").is_file():
        raise RuntimeError("Legacy handoff directory is missing the current team modules")
    sys.path.insert(0,str(directory))
    from anastasia_bot import handoff
    return handoff

async def deliveries(bot,handoff=None):
    enabled=bool(cfg.get("NOTION_TOKEN") and cfg.get("NOTION_DATA_SOURCE_ID"))
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20)) as session:
        while True:
            await deliver_once(bot,session,enabled,handoff)
            await asyncio.sleep(15)

@router.message()
async def unsupported(m:Message):
    if private(m): await m.answer("Пришлите текст, фото или документ. Голосовые пока не поддерживаются.")

async def main():
    global store,cfg
    cfg=config()
    # Do not silently run without a real manager destination.
    if not cfg.get("TOKEN") or not cfg.get("CHAT_ID") or int(cfg["CHAT_ID"])==0:
        raise SystemExit("Set TOKEN and CHAT_ID in private config.txt or environment.")
    if bool(cfg.get("NOTION_TOKEN")) != bool(cfg.get("NOTION_DATA_SOURCE_ID")):
        raise SystemExit("Configure both CRM fields, or neither.")
    store=Store(cfg.get("THEO_DB") or BASE/"theo_v2.db")
    bot=Bot(cfg["TOKEN"])
    dp=Dispatcher()
    dp.include_router(router)
    worker=asyncio.create_task(deliveries(bot,legacy_handoff()))
    try: await dp.start_polling(bot)
    finally:
        worker.cancel()
        await asyncio.gather(worker,return_exceptions=True)

if __name__=="__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
