import sqlite3,tempfile,unittest
from pathlib import Path
from rollout_production import validate,snapshot,restore_file,write_private,WRAPPER
class TestRollout(unittest.TestCase):
 def test_distinct_targets(self):
  ds="11111111-1111-1111-1111-111111111111"
  old={"TOKEN":"fake-old","CHAT_ID":"123"}
  test={"TOKEN":"fake-new","CHAT_ID":"456","NOTION_TOKEN":"fake","NOTION_DATA_SOURCE_ID":"22222222-2222-2222-2222-222222222222"}
  validate(old,test,ds)
  for bad in [dict(test,TOKEN="fake-old"),dict(test,CHAT_ID="123"),dict(test,NOTION_TOKEN=""),dict(test,NOTION_DATA_SOURCE_ID=ds)]:
   with self.assertRaises(ValueError):validate(old,bad,ds)
 def test_backup_rollback(self):
  with tempfile.TemporaryDirectory() as t:
   p=Path(t); old=p/"old";old.mkdir()
   (old/"telegram_bot.py").write_text("print('old')");(old/"zayavki.csv").write_text("id\n1\n")
   with sqlite3.connect(old/"bot_data.db") as db:
    db.execute("create table a(n int)");db.execute("insert into a values(1)")
   snapshot(old,p/"backup")
   (old/"telegram_bot.py").write_text(WRAPPER)
   restore_file(p/"backup"/"telegram_bot.py",old/"telegram_bot.py")
   self.assertEqual((old/"telegram_bot.py").read_text(),"print('old')")
   self.assertEqual((p/"backup"/"zayavki.csv").read_text(),"id\n1\n")
   with sqlite3.connect(p/"backup"/"bot_data.db") as db:self.assertEqual(db.execute("select n from a").fetchone()[0],1)
   write_private(p/"secret.txt","fake")
   self.assertEqual((p/"secret.txt").stat().st_mode & 0o777,0o600)
   with self.assertRaises(FileExistsError):write_private(p/"secret.txt","new")
if __name__=="__main__":unittest.main()
