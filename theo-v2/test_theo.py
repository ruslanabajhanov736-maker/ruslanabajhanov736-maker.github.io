import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from theo_core import Store, SERVICES, estimate, next_step, brief, notion_payload, price_text

class TestTheo(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.s=Store(Path(self.temp.name)/"test.db")
    def tearDown(self):
        self.temp.cleanup()
    def fill(self,uid,service):
        d=self.s.start(uid,service)
        self.s.answer(uid,"Тестовая задача")
        if service=="card":
            self.s.answer(uid,"3")
            self.s.answer(uid,"Ozon")
        if service!="manager":
            self.s.answer(uid,"Не знаю")
            self.s.answer(uid,"Не знаю")
        return self.s.draft(uid)
    def test_all_services(self):
        for i,k in enumerate(SERVICES):
            d=self.fill(i,k)
            self.assertEqual(next_step(d),"review")
            self.assertIn("Предварительная стоимость",brief(d))
            oid,new=self.s.confirm(i,d["id"],d["revision"],None)
            self.assertTrue(new)
            self.assertIsNone(self.s.draft(i))
            self.assertEqual(oid,d["id"])
    def test_prices(self):
        self.assertEqual(estimate("card",1),800)
        self.assertEqual(estimate("card",2),1600)
        self.assertEqual(estimate("card",3),1920)
        self.assertEqual(estimate("card",4),2560)
        self.assertEqual(estimate("visit"),3000)
        self.assertEqual(estimate("landing"),6000)
        self.assertEqual(estimate("business"),12000)
        self.assertEqual(estimate("shop"),20000)
        self.assertEqual(estimate("bot"),4000)
        self.assertEqual(estimate("ai"),7000)
        self.assertEqual(estimate("integration"),12000)
        self.assertIsNone(estimate("assistant"))
        self.assertIn("20%",price_text())
    def test_incomplete(self):
        d=self.s.start(123,"visit")
        with self.assertRaises(ValueError): self.s.confirm(123,d["id"],d["revision"])
        self.assertEqual(self.s.pending(True),[])
    def test_invalid_quantity(self):
        self.s.start(1,"card")
        self.s.answer(1,"Тест")
        for value in ("0","-1","1.5","три","10001"):
            with self.assertRaises(ValueError): self.s.answer(1,value)
        self.assertEqual(next_step(self.s.draft(1)),"quantity")
    def test_stale_confirmation(self):
        d=self.fill(1,"bot")
        updated=self.s.attach(1,"photo","fake-file","fake-unique")
        with self.assertRaises(ValueError): self.s.confirm(1,d["id"],d["revision"])
        self.s.confirm(1,updated["id"],updated["revision"])
    def test_duplicate_and_restart(self):
        d=self.fill(2,"visit")
        with ThreadPoolExecutor(max_workers=8) as pool:
            result=list(pool.map(lambda _: self.s.confirm(2,d["id"],d["revision"]),range(8)))
        self.assertEqual(sum(r[1] for r in result),1)
        restarted=Store(self.s.path)
        self.assertEqual(len(restarted.pending(False)),1)
        self.assertFalse(restarted.confirm(2,d["id"],d["revision"])[1])
    def test_ownership(self):
        d=self.fill(3,"manager")
        self.s.confirm(3,d["id"],d["revision"])
        with self.assertRaises(ValueError): self.s.confirm(4,d["id"],d["revision"])
    def test_files_and_outbox(self):
        d=self.fill(1,"card")
        d=self.s.attach(1,"photo","test-photo","unique")
        d=self.s.attach(1,"photo","test-photo","unique")
        d=self.s.attach(1,"document","test-doc","unique2")
        self.assertEqual(len(d["files"]),2)
        oid,_=self.s.confirm(1,d["id"],d["revision"])
        self.s.mark(oid,"manager_message",456)
        self.assertEqual(len(self.s.pending(False)),1)
        self.s.mark(oid,"attachments_sent",2)
        self.assertEqual(self.s.pending(False),[])
        self.assertEqual(len(self.s.pending(True)),1)
        self.s.mark(oid,"notion_id","fake-notion")
        self.assertEqual(self.s.pending(True),[])
        self.assertTrue(self.s.take(oid,1))
        self.assertFalse(self.s.take(oid,2))
    def test_crm_privacy(self):
        d=self.fill(55,"business")
        d["task"]="Личные данные fake@example.invalid"
        self.s.save(55,d)
        self.s.confirm(55,d["id"],d["revision"],"PRIVATE_HANDLE")
        order=self.s.pending(True)[0]
        payload=notion_payload(order,"test-ds")
        encoded=json.dumps(payload,ensure_ascii=False)
        self.assertNotIn("PRIVATE_HANDLE",encoded)
        self.assertNotIn("fake@example.invalid",encoded)
        self.assertNotIn("Контакт",encoded)
        self.assertEqual(payload["properties"]["Этап"]["status"]["name"],"Новая заявка")
    def test_draft_restart(self):
        self.s.start(7,"landing")
        self.s.answer(7,"Тест")
        self.assertEqual(next_step(Store(self.s.path).draft(7)),"budget")

if __name__=="__main__":
    unittest.main()
