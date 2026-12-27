"""Install tested Theo v2 from a private local test directory; no credentials printed."""
import argparse
import getpass
import json
import logging
import os
import shutil
import signal
import sqlite3
import subprocess
import sys
import time
import uuid
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

FIELDS={"Заказ / клиент","Этап","Услуга","Канал","Следующий шаг","Дата заявки","Оплата"}
WRAPPER='''# THEO_V2_WRAPPER — monitored entry point
import asyncio,logging,sys
from pathlib import Path
sys.path.insert(0,str(Path.home()/"Library"/"Application Support"/"INFO-Theo"/"v2"))
from theo_v2 import main
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
'''

def config(path):
    out={}
    for l in path.read_text(encoding="utf-8-sig").splitlines():
        if "=" in l and not l.lstrip().startswith("#"):
            k,_,v=l.partition("=");out[k.strip()]=v.strip()
    return out

def validate(old,test,ds):
    if not old.get("TOKEN") or not old.get("CHAT_ID") or old["CHAT_ID"]=="0":
        raise ValueError("Рабочий аккаунт/группа не настроены.")
    if old["TOKEN"]==test.get("TOKEN") or old["CHAT_ID"]==test.get("CHAT_ID"):
        raise ValueError("Тестовые и рабочие настройки совпадают.")
    if not test.get("NOTION_TOKEN") or not test.get("NOTION_DATA_SOURCE_ID"):
        raise ValueError("Тестовая CRM не настроена.")
    if uuid.UUID(ds)==uuid.UUID(test["NOTION_DATA_SOURCE_ID"]):
        raise ValueError("Указана тестовая, а не рабочая CRM.")

def write_private(path,text):
    with os.fdopen(os.open(path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),"w",encoding="utf-8") as f:f.write(text)

def tg(token,method,payload=None):
    req=Request("https://api.telegram.org/bot"+token+"/"+method,
        headers={"Content-Type":"application/json"},data=json.dumps(payload or {}).encode())
    with urlopen(req,timeout=12) as res:return json.load(res)["result"]

def notion_get(token,ds):
    req=Request("https://api.notion.com/v1/data_sources/"+ds,
        headers={"Authorization":"Bearer "+token,"Notion-Version":"2025-09-03"})
    with urlopen(req,timeout=12) as res:return json.load(res)

def running_scripts():
    out=subprocess.check_output(["ps","-axo","pid=,command="],text=True)
    found={}
    for line in out.splitlines():
        bits=line.strip().split(maxsplit=1)
        if len(bits)<2:continue
        pid,cmd=bits
        if not ("Python" in cmd or "python" in cmd) or " -c " in cmd:continue
        for script in ("telegram_bot.py","mechanic_bot.py"):
            if script in cmd:found.setdefault(script,[]).append(int(pid))
    return found

def restore_file(src,dst):
    temp=dst.with_suffix(".rollback.tmp")
    shutil.copy2(src,temp)
    os.replace(temp,dst)

def snapshot(legacy,backup):
    backup.mkdir(mode=0o700)
    shutil.copy2(legacy/"telegram_bot.py",backup/"telegram_bot.py")
    csv=legacy/"zayavki.csv"
    if csv.is_file():
        shutil.copy2(csv,backup/"zayavki.csv")
        (backup/"zayavki.csv").chmod(0o600)
    db=legacy/"bot_data.db"
    if db.is_file():
        src=sqlite3.connect(db.as_uri()+"?mode=ro",uri=True)
        dst=sqlite3.connect(backup/"bot_data.db")
        try:src.backup(dst)
        finally:src.close();dst.close()
        (backup/"bot_data.db").chmod(0o600)

def launch(launcher,legacy,log,pid_file):
    with log.open("ab") as out:
        proc=subprocess.Popen([sys.executable,"-u",str(launcher)],cwd=legacy,
            stdout=out,stderr=subprocess.STDOUT,start_new_session=True)
    pid_file.write_text(str(proc.pid),encoding="ascii")
    return proc

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--legacy-dir",type=Path,required=True)
    parser.add_argument("--production-data-source",required=True)
    parser.add_argument("--expected-username",required=True)
    args=parser.parse_args()
    legacy=args.legacy_dir.expanduser().resolve()
    test_dir=Path(__file__).resolve().parent
    base=Path.home()/"Library"/"Application Support"/"INFO-Theo"
    launcher=legacy/"telegram_bot.py"
    if not launcher.is_file() or "THEO_V2_WRAPPER" in launcher.read_text(encoding="utf-8"):
        print("Рабочий запуск уже изменён или отсутствует. Остановлено без изменений.");return
    if base.exists():
        print("Папка рабочей версии уже существует. Ничего не перезаписываю.");return
    try:
        old=config(legacy/"config.txt");test=config(test_dir/"config.txt")
        ds=str(uuid.UUID(args.production_data_source))
        validate(old,test,ds)
    except (ValueError,OSError) as exc:
        print("Настройки не готовы. Изменений нет.");return
    print("Проверяю рабочий Telegram и Notion без отправки сообщений...",flush=True)
    try:
        me=tg(old["TOKEN"],"getMe")
        if me.get("username","").lower()!=args.expected_username.lstrip("@").lower():
            print("Это не ожидаемый рабочий бот. Остановлено.");return
        chat=tg(old["TOKEN"],"getChat",{"chat_id":int(old["CHAT_ID"])})
        print("Аккаунт рабочего Тео и чат менеджеров подтверждены.",flush=True)
        if tg(old["TOKEN"],"getWebhookInfo").get("url"):
            print("У рабочего бота настроен webhook. Нужна ручная проверка.");return
        if not FIELDS.issubset(notion_get(test["NOTION_TOKEN"],ds).get("properties",{})):
            print("Поля рабочей CRM не совпали. Остановлено.");return
        print("Рабочая CRM доступна.",flush=True)
    except HTTPError as exc:
        print("Проверка API не прошла, код",exc.code,". Изменений нет.");return
    except Exception as exc:
        print("Сеть или API недоступны (",type(exc).__name__,"). Изменений нет.");return
    running=running_scripts()
    if running.get("mechanic_bot.py"):
        print("Механик активен: возможна гонка перезапуска. Изменений нет.");return
    pids=running.get("telegram_bot.py",[])
    pid_file=legacy/"logs"/"telegram.pid"
    recorded=pid_file.read_text().strip() if pid_file.exists() else ""
    if len(pids)>1 or (pids and str(pids[0])!=recorded):
        print("Найден неопознанный рабочий процесс. Ничего не останавливаю.");return
    print("Старые заявки и диалоги останутся в прежней базе; автоматического импорта нет.")
    if input("Сохранить резервную копию и запустить обновлённого рабочего Тео? (да/нет): ").strip().lower()!="да":
        print("Отменено.");return
    base.mkdir(mode=0o700,parents=True,exist_ok=False)
    backup=base/"backup";snapshot(legacy,backup)
    app=base/"v2";app.mkdir(mode=0o700)
    for name in ("theo_core.py","theo_v2.py","requirements.txt"):
        shutil.copy2(test_dir/name,app/name)
    cfg={k:old.get(k,"") for k in ("TOKEN","CHAT_ID","AI_KEY","AI_URL","AI_MODEL")}
    cfg.update({"NOTION_TOKEN":test["NOTION_TOKEN"],"NOTION_DATA_SOURCE_ID":ds,
                "THEO_LEGACY_DIR":str(legacy),"THEO_DB":str(base/"theo_v2.db")})
    write_private(app/"config.txt","\n".join(k+" = "+v for k,v in cfg.items())+"\n")
    staged=base/"telegram_bot_wrapper.py";staged.write_text(WRAPPER,encoding="utf-8")
    compile(WRAPPER,"telegram_bot.py","exec")
    for name in ("theo_core.py","theo_v2.py"):
        compile((app/name).read_text(encoding="utf-8"),name,"exec")
    previous_running=bool(pids)
    proc=None;swapped=False;old_stopped=False
    log=legacy/"logs"/"telegram.log";log.parent.mkdir(exist_ok=True)
    before=log.stat().st_size if log.exists() else 0
    try:
        if pids:
            os.kill(pids[0],signal.SIGTERM)
            for _ in range(20):
                try:os.kill(pids[0],0)
                except ProcessLookupError:
                    old_stopped=True;break
                time.sleep(.25)
            else:raise RuntimeError("Former bot did not stop safely")
        restore_file(staged,launcher);swapped=True
        proc=launch(launcher,legacy,log,pid_file)
        ok=False
        for _ in range(24):
            time.sleep(1)
            if proc.poll() is not None:break
            with log.open("rb") as f:
                f.seek(before);recent=f.read().decode(errors="replace").lower()
            if "telegramconflicterror" in recent or "terminated by other getupdates request" in recent:break
            if "run polling for bot" in recent:
                ok=True;break
        if not ok:raise RuntimeError("New bot did not confirm polling")
        time.sleep(4)
        with log.open("rb") as f:
            f.seek(before);recent=f.read().decode(errors="replace").lower()
        if proc.poll() is not None or "telegramconflicterror" in recent:raise RuntimeError("New bot did not stay ready")
        print("ГОТОВО: рабочий Тео запущен. PID:",proc.pid)
        print("Резервная копия сохранена. Другие боты не перезапускались.")
        print("Проверь /start в рабочем Тео; не создавай фиктивную заявку в рабочей CRM.")
    except Exception:
        if proc and proc.poll() is None:
            proc.terminate()
            try:proc.wait(timeout=8)
            except subprocess.TimeoutExpired:
                print("Новый процесс не остановился; ручная проверка нужна.")
                return
        if swapped:restore_file(backup/"telegram_bot.py",launcher)
        if previous_running and old_stopped:launch(launcher,legacy,log,pid_file)
        elif proc and pid_file.exists() and pid_file.read_text().strip()==str(proc.pid):pid_file.unlink()
        print("Запуск не подтвердился, прежний файл восстановлен. Резервная копия сохранена.")

if __name__=="__main__":main()
