import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
import theo_v2 as botmod
from theo_core import Store

class Response:
    def __init__(self,status,body): self.status=status; self.body=body
    async def __aenter__(self): return self
    async def __aexit__(self,*args): return False
    async def json(self): return self.body
class MockNotion:
    def __init__(self): self.calls=[]; self.found=False; self.fail_create=True
    def post(self,url,headers,json):
        self.calls.append((url,json))
        if url.endswith("/query"):
            return Response(200,{"results":[{"id":"page-123"}] if self.found else []})
        if self.fail_create:
            # Simulate creation succeeded but response was lost/failed.
            self.found=True
            self.fail_create=False
            return Response(503,{})
        return Response(201,{"id":"page-123"})

class TestDelivery(unittest.IsolatedAsyncioTestCase):
    async def test_failure_and_recovery(self):
        with tempfile.TemporaryDirectory() as temp:
            s=Store(Path(temp)/"t.db")
            botmod.store=s
            botmod.cfg={"CHAT_ID":"-100123456789","NOTION_TOKEN":"fake","NOTION_DATA_SOURCE_ID":"fake-ds"}
            d=s.start(11,"visit")
            for answer in ("test client private@example.invalid","Не знаю","Не знаю"):
                d=s.answer(11,answer)
            s.confirm(11,d["id"],d["revision"],"private_test_handle")
            fake_bot=SimpleNamespace(send_message=AsyncMock(side_effect=[RuntimeError("test"),SimpleNamespace(message_id=7)]))
            mock=MockNotion()
            await botmod.deliver_once(fake_bot,mock,True)
            self.assertEqual(len(s.pending(True)),1)
            await botmod.deliver_once(fake_bot,mock,True)
            self.assertEqual(s.pending(True),[])
            self.assertEqual(fake_bot.send_message.await_count,2)
            creates=[payload for url,payload in mock.calls if url.endswith("/pages")]
            self.assertEqual(len(creates),1)
            self.assertNotIn("private@example.invalid",json.dumps(creates[0]))
            self.assertNotIn("private_test_handle",json.dumps(creates[0]))
            await botmod.deliver_once(fake_bot,mock,True)
            self.assertEqual(fake_bot.send_message.await_count,2)

    async def test_old_smm_handoff_once_after_manager_delivery(self):
        with tempfile.TemporaryDirectory() as temp:
            s=Store(Path(temp)/"t.db")
            botmod.store=s
            botmod.cfg={"CHAT_ID":"-100123456789"}
            d=s.start(22,"visit")
            for answer in ("test","Не знаю","Не знаю"):
                d=s.answer(22,answer)
            s.confirm(22,d["id"],d["revision"])
            fake_bot=SimpleNamespace(send_message=AsyncMock(side_effect=[RuntimeError("test"),SimpleNamespace(message_id=7)]))
            legacy=AsyncMock()
            await botmod.deliver_once(fake_bot,None,False,legacy)
            self.assertEqual(legacy.await_count,0)
            await botmod.deliver_once(fake_bot,None,False,legacy)
            self.assertEqual(legacy.await_count,1)
            self.assertEqual(legacy.await_args.args[1],7)
            await botmod.deliver_once(fake_bot,None,False,legacy)
            self.assertEqual(legacy.await_count,1)
            self.assertEqual(s.order(d["id"])["smm_state"],"attempted")
