"""Feed synthetic Telegram updates into the real aiogram dispatcher. No network."""
import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from aiogram import Bot, Dispatcher
from aiogram.client.session.base import BaseSession
from aiogram.methods import SendMessage, AnswerCallbackQuery
from aiogram.types import Update, Message
import theo_v2 as botmod
from theo_core import Store

class OfflineSession(BaseSession):
    def __init__(self):
        super().__init__()
        self.sent=[]
    async def close(self): pass
    async def stream_content(self,*a,**kw):
        if False: yield b""
    async def make_request(self,bot,method,timeout=None):
        self.sent.append(method)
        if isinstance(method,SendMessage):
            return Message.model_validate({"message_id":len(self.sent)+1000,"date":1700000000,
                "chat":{"id":int(method.chat_id),"type":"private"},"text":method.text},context={"bot":bot})
        if isinstance(method,AnswerCallbackQuery): return True
        raise AssertionError(f"Unexpected real API method {type(method)}")

class TestTelegram(unittest.IsolatedAsyncioTestCase):
    async def test_order_confirm_and_offline_fallback(self):
        with tempfile.TemporaryDirectory() as temp:
            botmod.store=Store(Path(temp)/"t.db")
            botmod.cfg={"CHAT_ID":"-100123456789"}
            botmod.consulting.clear()
            session=OfflineSession()
            bot=Bot("123456789:TEST_TOKEN_NOT_REAL_TEST_TOKEN",session=session)
            dp=Dispatcher()
            dp.include_router(botmod.router)
            user={"id":77,"is_bot":False,"first_name":"Demo"}
            chat={"id":77,"type":"private"}
            count=0
            async def message(text):
                nonlocal count
                count+=1
                obj=Update.model_validate({"update_id":count,"message":{
                    "message_id":count,"from":user,"chat":chat,"date":1700000000,"text":text}},context={"bot":bot})
                await dp.feed_update(bot,obj)
            async def callback(data):
                nonlocal count
                count+=1
                obj=Update.model_validate({"update_id":count,"callback_query":{
                    "id":str(count),"from":user,"chat_instance":"demo","data":data,"message":{
                        "message_id":count,"chat":chat,"date":1700000000,"text":"menu"}}},context={"bot":bot})
                await dp.feed_update(bot,obj)
            await message("/start")
            await callback("menu:order")
            await callback("service:card")
            await message("Тестовый товар")
            await message("3")
            await message("Ozon")
            await message("2500")
            await message("2 дня")
            d=botmod.store.draft(77)
            self.assertIn("1 920 ₽",session.sent[-1].text)
            self.assertEqual(len(botmod.store.pending(False)),0)
            confirm=f"confirm:{d['id']}:{d['revision']}"
            await callback(confirm)
            await callback(confirm)
            self.assertEqual(len(botmod.store.pending(False)),1)
            self.assertIn("уже сохранена",session.sent[-1].text)
            await message("/prices")
            self.assertIn("12 000 ₽",session.sent[-1].text)
            await callback("menu:ask")
            await message("Что вы делаете?")
            self.assertIn("менеджера",session.sent[-1].text)
            await bot.session.close()
            botmod.router._parent_router=None

if __name__=="__main__": unittest.main()
