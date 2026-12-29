import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

from app.filters import Filters, matches, parse_q
from app.geo import match_city, match_district, point_in_polygon
from app.models import Listing
from app.pipeline import is_dup, quality
from app.textparse import parse_text


def L(**kw):
    base = dict(id=1, source="4zida", source_id="a", deal="rent", city="beograd", district="Vračar", price=700.0,
                m2=50.0, rooms=2.0, floor=2, total_floors=5, active=True, is_canonical=True, hidden_reason=None,
                lat=44.8, lng=20.47, geo_exact=True, photos=["x"], advertiser="owner", furnished="yes", pets=True,
                market_delta=-10.0, title="t", description="d", address=None, area=None, phash=None)
    base.update(kw)
    x = Listing()
    for k, v in base.items():
        setattr(x, k, v)
    return x


def test_parse_ru_rent():
    d = parse_text("Сдается двухкомнатная квартира 55 м2, Врачар, 3/5 этаж, 750€ в месяц. Без комиссии", "beograd")
    assert d["deal"] == "rent" and d["price"] == 750 and d["m2"] == 55 and d["rooms"] == 2.0
    assert d["district"] == "Vračar" and d["advertiser"] == "owner" and d["floor"] == 3 and d["lang"] == "ru"


def test_parse_sale_and_daily_and_request():
    assert parse_text("Prodaje se trosoban stan Novi Beograd blok 45, 78 m², cena 245.000 €")["price"] == 245000
    d = parse_text("Посуточно студия в центре Нови Сада, 45€ за ночь")
    assert d["deal"] == "daily" and d["city"] == "novi-sad"
    assert parse_text("Ищу квартиру на Врачаре до 600 евро")["is_request"]


def test_geo():
    assert match_city("stan u Novom Sadu, Liman") == "novi-sad"
    assert match_district("Квартира на Дорћолу", "beograd") == "Stari grad"
    assert match_district("milion evra", "beograd") is None
    sq = [[0, 0], [1, 0], [1, 1], [0, 1]]
    assert point_in_polygon(0.5, 0.5, sq) and not point_in_polygon(1.5, 0.5, sq)


def test_filters_match():
    x = L()
    assert matches(x, Filters(deal="rent", city="beograd", price_max=800, rooms=[2], districts=["Vračar"], owner=True,
                              pets=True, below_market=True))
    assert not matches(x, Filters(price_max=600))
    assert not matches(x, Filters(rooms=[1]))
    assert matches(L(rooms=5.0), Filters(rooms=[4]))
    assert not matches(x, Filters(polygon=[[0, 0], [1, 0], [1, 1]]))
    assert not matches(L(floor=5), Filters(not_last=True))


def test_search_by_size():
    assert parse_q("75") == ([], [75.0])
    assert parse_q("Врачар 57,5 м²") == (["vracar"], [57.5])
    assert parse_q("75 кв врачар") == (["vracar"], [75.0])
    assert parse_q("75 кв. м Milana") == (["milana"], [75.0])
    assert parse_q("60 квадратов") == ([], [60.0])
    assert parse_q("Kralja Milana 12") == (["kralja", "milana", "12"], [])   # a house, not a size
    assert parse_q("Врачар,") == (["vracar"], []) and parse_q("Врачар, 75 м²") == (["vracar"], [75.0])
    assert parse_q("Врачар 75") == parse_q("75, Врачар") == (["vracar"], [75.0])
    assert parse_q("Новый Београд, 60") == parse_q("Novi Beograd, 60") == parse_q("Новый-Белград 60") == (["novi beograd"], [60.0])
    # every Russian name on a card finds its district, and the name of the chosen city changes nothing
    from app.geo import RU_NAMES, fold
    for sr, ru in RU_NAMES.items():
        for q in (ru, ru.replace("-", " "), ru.lower() + ", 57", f"{ru} 57"):
            assert parse_q(q)[0] == [fold(sr)], q
    assert parse_q("Врачар, Белград") == parse_q("Vračar, Beograd") == (["vracar"], []) and parse_q("Белград") == ([], [])
    assert parse_q("Лиман, Нови-Сад", "novi-sad") == (["liman"], []) and parse_q("Београд на води")[0] == ["beograd na vodi"]
    assert parse_q("Његошева 12, Врачар") == (["njegoseva", "12", "vracar"], []) and parse_q(",") == ([], [])
    x = Listing(city="beograd", deal="rent", active=True, is_canonical=True, m2=74, search_text="vracar")
    assert matches(x, Filters(q="75 м2")) and not matches(x, Filters(q="90"))


def test_dedup_and_quality():
    a = L(id=1, source="4zida")
    b = L(id=2, source="cityexpert", lat=44.8005, lng=20.4702, price=720.0)
    assert is_dup(a, b)
    assert not is_dup(a, L(id=3, source="cityexpert", lat=44.82, lng=20.47))
    assert quality(L(price=20.0)) == "bad_price"
    assert quality(L(photos=[])) == "no_photo"


def test_init_data(monkeypatch):
    from app import tgapi
    monkeypatch.setenv("BOT_TOKEN", "123:ABC")
    data = {"auth_date": str(int(time.time())), "user": json.dumps({"id": 7, "first_name": "M"})}
    check = "\n".join(f"{k}={v}" for k, v in sorted(data.items()))
    secret = hmac.new(b"WebAppData", b"123:ABC", hashlib.sha256).digest()
    data["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    assert tgapi.verify_init_data(urlencode(data))["id"] == 7
    data["hash"] = "0" * 64
    assert tgapi.verify_init_data(urlencode(data)) is None
