"""The rules were checked on 493 real posts; these are the shapes that used to go wrong."""
from types import SimpleNamespace

from app import tgtext as t
from app.textparse import parse_text


def test_rent_is_not_the_parking_place():
    assert t.rent_price("• Парковочное место — дополнительно 100 € в месяц\nСтоимость аренды: 1 100 € / месяц + депозит") == 1100
    assert t.rent_price("€850/мес.\nЕсть паркинг-место (+100€)") == 850
    assert t.rent_price("Центральное отопление, водоснабжение и интернет 100 €.\n750 € + депозит") == 750
    assert t.rent_price("Суммарно все счета в самый холодный месяц около 130 евро.\n550 евро в месяц, один депозит.") == 550
    assert t.rent_price("Цена:\n400 €\nДепозит:\n800 €") == 400
    assert t.rent_price("Депозит 300 €") is None


def test_square_metres_do_not_glue_to_the_price():
    assert t.rent_price("(1 спальня) 50м2 700 евро") == 700
    p = parse_text("Аренда. (1 спальня) 50м2 700 евро", "beograd", "rent")
    assert (p["price"], p["m2"]) == (700, 50)


POST = """#до500\n🏡\nАренда\nСдаётся двухкомнатная квартира.\n📌\nБелый картон и документы для внж предоставляют.\n🐾\nРазрешено проживание с домашними любимцами.\nДополнительная информация:
✔️\nБелград/Чукарица\n✔️\nПлощадь: 54 м²\n✔️\nКомнат: 2\n✔️\nПланировка: кухня, спальня, гостиная\n✔️\nЭтаж: 3/4\n📍\nЛОКАЦИЯ:\nhttps://maps.app.goo.gl/5fr9Ba5YYdVDeSf9A?g_st=it\n💶\nСтоимость: 500€ / месяц + депозит
☎️\nСвяжитесь с нами для записи на просмотр: +381629451770 (WhatsApp, Viber, Telegram)"""


def test_description_is_readable():
    assert t.tidy(POST) == ("Сдаётся двухкомнатная квартира.\n\n• Белый картон и документы для ВНЖ предоставляют.\n• Разрешено проживание с домашними любимцами.\n"
                            "• Планировка: кухня, спальня, гостиная")
    assert t.tidy("**Stan je nov.**\n- **Lift: da**\n- Terasa") == "Stan je nov.\n\n• Lift\n• Terasa"
    assert t.tidy("") == t.tidy(None) == t.tidy("#a #b\n🏡") == ""


def test_contacts():
    assert t.contacts(POST) == {"phone": "+381 62 945 1770"}
    assert t.contacts("Пишите @mary16111111 или mail neretvanska5@gmail.com") == {"telegram": "mary16111111"}
    assert t.contacts("тел 062/945-1770")["phone"] == "+381 62 945 1770"
    assert t.contacts("почта a.bcdef@gmail.com, 15.12.2026, 500 €") == {}


def test_address_and_service_ads():
    assert t.address("📍\nЛокация: ул. Капетан Мишина, 8.") == "Капетан Мишина, 8"
    assert t.address("Локация: Врачар") is None
    assert t.is_service_ad("ИП + ВНЖ под ключ — €550") and not t.is_service_ad("Квартира 40 м², помогу: ВНЖ под ключ")


def test_map_links_go_only_to_google():
    asked = []

    class C:
        def get(self, u, follow_redirects):
            asked.append(u)
            return SimpleNamespace(headers={"location": "https://www.google.com/maps/place/X/@44.8,20.4,17z/data=!3m1!8m2!3d44.8036218!4d20.4071944"})
    assert t.resolve(C(), POST)[0] == (44.8036218, 20.4071944)
    assert asked == ["https://maps.app.goo.gl/5fr9Ba5YYdVDeSf9A?g_st=it"]
    for bad in ("http://127.0.0.1/maps", "https://maps.app.goo.gl.evil.rs/x", "нет ссылки"):
        assert t.resolve(C(), bad) == (None, None)
    assert len(asked) == 1
    assert t.point_in_url("https://maps.google.com/?q=44.81,20.46") == (44.81, 20.46)
    assert t.address_in_url("https://www.google.com/maps?q=Maxi+Parket,+%D0%88%D1%83%D0%B6%D0%BD%D0%B8+%D0%B1%D1%83%D0%BB%D0%B5%D0%B2%D0%B0%D1%80+122,+%D0%91%D0%B5%D0%BE%D0%B3%D1%80%D0%B0%D0%B4+106314") == "Јужни булевар 122"


def test_exact_point_sets_the_district_and_hides_other_towns():
    from app.geocode import far, place
    from app.models import Listing
    x = Listing(source="tg", city="beograd", deal="rent", price=500, photos=["a"], district="Vračar")
    place(x, 44.8036, 20.4071)
    assert x.geo_exact and x.hidden_reason is None
    place(x, 45.38, 20.39)
    assert x.hidden_reason == "other_city" and far("beograd", 45.38, 20.39)
