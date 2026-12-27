"""Detect drift between the public site price list and the bot. No network."""
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path
from theo_core import SERVICES, estimate

class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts=[]
    def handle_data(self,data):
        self.parts.append(data)
def site_text():
    p=Text()
    p.feed((Path(__file__).resolve().parent.parent/"contact.html").read_text(encoding="utf-8"))
    return " ".join(" ".join(p.parts).replace("\xa0"," ").split())
class TestSitePrices(unittest.TestCase):
    def test_public_prices(self):
        txt=site_text()
        names={"visit":"Сайт-визитка","landing":"Лендинг для продаж",
               "business":"Сайт для бизнеса под ключ","shop":"Интернет-магазин",
               "bot":"Бот для заявок","ai":"ИИ-консультант","integration":"Бот с интеграцией"}
        for k,name in names.items():
            rub=f"{SERVICES[k][1]:,}".replace(","," ")
            self.assertRegex(txt,re.escape(name)+r"\s*—\s*от\s*"+re.escape(rub)+r"\s*₽",k)
        self.assertRegex(txt,r"Карточка товара.*?от 800 ₽")
        self.assertRegex(txt,r"от трёх карточек.*?скидка 20%")
        self.assertEqual(estimate("card",3),1920)
        self.assertIn("Личный ИИ-ассистент — по смете",txt)
        self.assertIn("Домен, хостинг и платные сервисы оплачиваются отдельно",txt)

if __name__=="__main__": unittest.main()
