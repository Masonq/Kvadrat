"""Password recovery, connections, promotion, comparing, masters added by the owner, copies of the database."""
import os
from datetime import datetime, timedelta
from pathlib import Path

import pytest

if not os.environ.get("TEST_DATABASE_URL"):
    pytest.skip("no TEST_DATABASE_URL", allow_module_level=True)

from fastapi.testclient import TestClient  # noqa: E402

from app.api import app  # noqa: E402,I001  (first: the other modules need it loaded)
from app import ai, backup, cache, config, extra, kvart, mail, promo, scrape, tgapi  # noqa: E402
from app.db import session_scope  # noqa: E402
from app.models import AuthSession, Listing, LoginCode, PromoOrder, Provider, User, now  # noqa: E402
from test_kvart import flat, user  # noqa: E402


@pytest.fixture(scope="module")
def c():
    with TestClient(app) as cl:
        yield cl


@pytest.fixture(scope="module")
def adm(c):
    kvart._hits.clear()
    return {"Authorization": "Bearer " + c.post("/api/auth/admin", json={"code": "test-admin-code-123"}).json()["token"]}


@pytest.fixture(autouse=True)
def fresh():
    kvart._hits.clear()
    config.save_keys({k: "" for l in extra.FIELDS.values() for k in l} | {"BOT_USERNAME": ""})


def me(c, h):
    return c.get("/api/me", headers=h).json()["user"]


def live(c, adm, h, **kw):
    x = flat(c, h, **kw).json()
    assert c.post(f"/api/admin/moderation/{x['id']}", json={"action": "approve"}, headers=adm).status_code == 200
    return x["id"]


def test_forgot_password(c, monkeypatch):
    sent = []
    monkeypatch.setattr(extra._pool, "submit", lambda f, *a: sent.append(a))
    h = user(c, "Забывчивый")
    e = me(c, h)["email"]
    assert c.post("/api/auth/forgot", json={"email": e}).status_code == 503          # mail is not connected
    config.save_keys({"MAIL_USER": "kvart@gmail.com", "MAIL_PASS": "x"})
    assert c.post("/api/auth/forgot", json={"email": "nobody@test.rs"}).json() == {"ok": True} and not sent
    c.post("/api/auth/forgot", json={"email": e})
    c.post("/api/auth/forgot", json={"email": e.upper(), "lang": "en"})
    old, new = (s[3][1].split("#")[1] for s in sent)
    assert sent[0][1] == "Kvart: новый пароль" and sent[1][1] == "Kvart: new password"
    assert c.post("/api/auth/reset", json={"token": old, "password": "password2"}).status_code == 410     # a newer link was asked for
    assert c.post("/api/auth/reset", json={"token": new, "password": "short"}).status_code == 400
    assert c.post("/api/auth/reset", json={"token": new, "password": "password2"}).json()["token"]
    assert c.post("/api/auth/reset", json={"token": new, "password": "password3"}).status_code == 410     # works once
    assert me(c, h) is None                                                          # other devices are signed out
    assert c.post("/api/auth/login", json={"email": e, "password": "password2"}).status_code == 200


def test_connections_are_for_the_owner_and_hide_secrets(c, adm, monkeypatch):
    h = user(c, "Любопытный")
    assert c.get("/api/admin/connections", headers=h).status_code == 403
    assert c.post("/api/admin/connections", json={"group": "bot", "values": {"BOT_TOKEN": "1"}}, headers=h).status_code == 403
    r = c.post("/api/admin/connections", json={"group": "bot", "values": {"BOT_TOKEN": "bad"}}, headers=adm)
    assert r.status_code == 400 and r.json()["detail"].startswith("say:")
    monkeypatch.setattr(extra, "_bot_check", lambda t: ("kvart_test_bot", None))
    tok = "123456789:" + "A" * 35
    r = c.post("/api/admin/connections", json={"group": "bot", "values": {"BOT_TOKEN": tok}}, headers=adm)
    assert r.json()["bot"] == "kvart_test_bot" and tok not in r.text and r.json()["fields"]["BOT_TOKEN"]["value"] == "…AAAA"
    assert c.get("/api/me").json()["bot"] == "kvart_test_bot"
    assert oct(config.KEYS_FILE.stat().st_mode)[-3:] == "600"
    assert c.post("/api/admin/connections", json={"group": "bot", "values": {"ADMIN_CODE": "x"}}, headers=adm).status_code == 400
    monkeypatch.setattr(mail, "send", lambda *a, **k: "Почта не приняла пароль")
    r = c.post("/api/admin/connections", json={"group": "mail", "values": {"MAIL_USER": "a@gmail.com", "MAIL_PASS": "bad"}}, headers=adm)
    assert r.status_code == 400 and not mail.ready()                                 # wrong keys are not kept


def tg_user(tid, name="tg"):
    with session_scope() as s:
        u = User(tg_id=tid, name=name, username=name, lang="ru")
        s.add(u)
        s.flush()
        return u.id


def test_telegram_moves_to_the_mail_account(c):
    h = user(c, "Почтовый")
    uid = me(c, h)["id"]
    t = tg_user(111)
    with session_scope() as s:
        s.add(LoginCode(code="link-me"))
    assert c.get("/api/me/telegram?code=link-me", headers=h).json() == {"pending": True}
    with session_scope() as s:
        s.get(LoginCode, "link-me").user_id = t
    r = c.get("/api/me/telegram?code=link-me", headers=h).json()
    assert r["user"]["tg"] and r["user"]["id"] == uid
    with session_scope() as s:
        assert s.get(User, t) is None and s.get(User, uid).tg_id == 111
    assert c.get("/api/me/telegram?code=link-me", headers=h).status_code == 410
    # a Telegram account with its own life is not swallowed
    h2, busy = user(c, "Второй"), tg_user(222)
    with session_scope() as s:
        s.add(LoginCode(code="link-busy", user_id=busy))
        s.add(Provider(user_id=busy, category="other", name="Мастер", about="Мастер с опытом и отзывами"))
    assert c.get("/api/me/telegram?code=link-busy", headers=h2).status_code == 409
    with session_scope() as s:
        assert s.get(User, busy).tg_id == 222


def test_price_against_the_district_and_compare(c, adm):
    h = user(c, "Хозяин")
    with session_scope() as s:
        s.query(User).filter(User.id == me(c, h)["id"]).update({"partner": True})
    ids = [live(c, adm, h, price=p, m2=50, rooms=2.0) for p in (600, 620, 640, 650, 660, 680, 700, 720, 650)]
    cheap, dear, bait, other = (live(c, adm, h, price=p, m2=m, rooms=2.0) for p, m in ((560, 50), (900, 50), (250, 50), (650, 200)))
    b = lambda i: c.get(f"/api/listings/{i}").json()["bench"]      # noqa: E731
    assert b(ids[3])["verdict"] == "ok" and b(cheap)["verdict"] == "low" and b(dear)["verdict"] == "high" and b(bait)["verdict"] == "odd"
    assert b(other) is None                                                          # nothing of that size to compare with
    r = c.post("/api/compare", json={"ids": [dear, cheap, 999999, ids[0]]}).json()["items"]
    assert [x["id"] for x in r] == [dear, cheap]                                     # three at most, unknown ones are skipped
    hidden = flat(c, h, price=655, m2=51).json()["id"]
    assert not c.post("/api/compare", json={"ids": [hidden]}).json()["items"]        # not checked by a moderator yet


def test_promotion(c, adm, monkeypatch):
    calls = []
    monkeypatch.setattr(tgapi, "call", lambda m, **p: calls.append((m, p)) or {"ok": True, "result": "https://t.me/$inv"})
    h, alien = user(c, "Продавец"), user(c, "Чужой")
    a, b = live(c, adm, h, price=500, m2=41), live(c, adm, h, price=510, m2=62)
    q = {"filters": {"deal": "rent"}, "sort": "best"}
    order = lambda: [x["id"] for x in c.post("/api/search", json={**q, "limit": 60}).json()["items"]]      # noqa: E731
    assert order().index(b) < order().index(a)
    assert c.post("/api/promo", json={"listing": a, "kind": "top"}, headers=h).status_code == 400        # switched off
    config.save_keys({"BOT_TOKEN": "t", "BOT_USERNAME": "kv_bot"})
    v = {x["key"]: x["value"] for x in c.get("/api/admin/settings", headers=adm).json()["items"]}
    assert c.post("/api/admin/settings", json={"values": {**v, "promo_on": 1}}, headers=adm).status_code == 200
    assert c.get("/api/promo").json()["on"]
    assert c.post("/api/promo", json={"listing": a, "kind": "top"}, headers=alien).status_code == 404
    assert c.post("/api/promo", json={"listing": a, "kind": "top"}, headers=h).json()["url"] == "https://t.me/$inv"
    inv = next(p for m, p in calls if m == "createInvoiceLink")
    assert inv["currency"] == "XTR" and inv["prices"][0]["amount"] == 250
    pre = {"invoice_payload": inv["payload"], "currency": "XTR", "total_amount": 250}
    assert promo.check(pre) is None and promo.check({**pre, "total_amount": 1}) and promo.check({**pre, "invoice_payload": "promo:99999"})
    msg = {"from": {"id": 5}, "successful_payment": {"invoice_payload": inv["payload"], "telegram_payment_charge_id": "ch1"}}
    assert promo.paid(msg) and not promo.paid(msg)                                   # a repeated update gives nothing twice
    assert promo.check(pre)
    assert order()[0] == a
    card = c.get(f"/api/listings/{a}").json()
    assert card["top"] and not card["color"]
    with session_scope() as s:
        x = s.get(Listing, a)
        assert timedelta(days=6.9) < x.top_until - now() < timedelta(days=7.1)
        oid = s.query(PromoOrder).filter_by(charge="ch1").one().id
    assert c.post("/api/admin/promo", json={"listing": a, "kind": "top"}, headers=adm).json()["days"] == 7     # adds to what is left
    with session_scope() as s:
        assert s.get(Listing, a).top_until - now() > timedelta(days=13.9)
    assert c.post(f"/api/admin/promo/{oid}/refund", headers=adm).status_code == 200
    assert ("refundStarPayment", {"user_id": 5, "telegram_payment_charge_id": "ch1"}) in calls
    assert c.post(f"/api/admin/promo/{oid}/refund", headers=adm).status_code == 404
    assert c.post("/api/admin/promo", json={"listing": a, "kind": "top"}, headers=h).status_code == 403


def test_master_added_by_the_owner(c, adm):
    body = {"category": "plumber", "name": "Горан", "about": "Чиню краны и трубы, опыт десять лет", "phone": "+381 60 1234567"}
    h = user(c, "Горан")
    assert c.post("/api/admin/masters", json=body, headers=h).status_code == 403
    assert c.post("/api/admin/masters", json={**body, "phone": ""}, headers=adm).status_code == 400
    code = c.post("/api/admin/masters", json=body, headers=adm).json()["link"].rsplit("/", 1)[1]
    p = next(x for x in c.get("/api/services/plumber").json()["items"] if x["name"] == "Горан")
    assert p["unclaimed"] and code not in str(p)
    assert c.post("/api/chats", json={"topic": "provider", "id": p["id"]}, headers=h).status_code == 404   # nobody would read it
    assert not any(u["name"] == "Горан" and not u["email"] for u in c.get("/api/admin/users?q=Горан", headers=adm).json()["items"])
    assert c.get(f"/api/claim/{code}").json()["name"] == "Горан"
    assert c.post(f"/api/claim/{code}").status_code == 401
    assert c.post(f"/api/claim/{code}", headers=h).json() == {"category": "plumber"}
    assert c.get(f"/api/claim/{code}").status_code == 404
    assert c.get("/api/services/mine", headers=h).json()["cards"][0]["name"] == "Горан"
    code = c.post("/api/admin/masters", json={**body, "name": "Передумал"}, headers=adm).json()["link"].rsplit("/", 1)[1]
    assert c.delete(f"/api/claim/{code}").status_code == 200
    assert not any(x["name"] == "Передумал" for x in c.get("/api/services/plumber").json()["items"])


def test_texts_are_translated_ahead(c, adm, monkeypatch):
    with session_scope() as s:
        s.add(Listing(source="4zida", source_id="tr1", url="u", deal="rent", city="beograd", lang="sr", description="Lep stan u centru grada, blizu parka", price=500, m2=50))
    monkeypatch.setattr(ai, "translate", lambda t, d, l, s: {"title": t, "description": "Хорошая квартира"})
    monkeypatch.setattr(ai, "enabled", lambda: True)
    assert c.get("/api/admin/connections", headers=adm).json()["untranslated"] == 1
    assert scrape.translate_new() == {"done": 1, "failed": 0} and scrape.translate_new() == {"done": 0, "failed": 0}
    with session_scope() as s:
        x = s.query(Listing).filter_by(source_id="tr1").one()
        assert x.translations["ru"]["description"] == "Хорошая квартира"
        from app.pipeline import apply_detail
        apply_detail(x, {"description": "Drugi tekst oglasa za isti stan"})
        assert x.translations == {}


def test_notices_speak_the_persons_language(c, adm):
    h = user(c, "John")
    c.post("/api/me", json={"lang": "en"}, headers=h)
    live(c, adm, h, price=777, m2=44)
    assert c.get("/api/notices", headers=h).json()["items"][0]["title"] == "Your listing is live"
    assert c.get("/api/articles?lang=sr").json()["items"][0]["title"].startswith("Beli karton")


def test_backup_can_be_restored(c):
    r = backup.run()
    f = backup.DIR / r["file"]
    assert oct(f.stat().st_mode)[-3:] == "600" and r["size"] > 1000
    with session_scope() as s:
        n = s.query(User).count()
        s.query(AuthSession).delete()
        s.query(User).filter(User.name == "John").delete()
    from app.db import engine
    engine.dispose()
    backup.restore(f.name)
    with session_scope() as s:
        assert s.query(User).count() == n


def test_old_copies_are_thinned():
    t = datetime(2026, 12, 24, 4)
    l = [Path(f"kvart-{t - timedelta(days=d):%Y%m%d-%H%M}.dump") for d in range(0, 100)]
    keep = set(l) - set(backup.outdated(l, t))
    assert set(l[:15]) <= keep and 6 <= len(keep) - 15 <= 8 and l[99] not in keep


def test_limits_without_redis():
    cache.hits.clear()
    assert [cache.allow("x", 2, 60) for _ in range(3)] == [True, True, False]
    cache.put("k", {"a": 1}, 60)
    assert cache.get("k") == {"a": 1} and cache.get("no") is None


def test_saving_from_two_tabs_at_once(c, adm):
    from concurrent.futures import ThreadPoolExecutor
    h, o = user(c, "Две вкладки"), user(c, "Сдаёт")
    ids = [live(c, adm, o, price=700 + i, m2=80 + 3 * i) for i in range(3)]
    kvart._hits.clear()
    with ThreadPoolExecutor(8) as p:
        r = list(p.map(lambda i: c.post("/api/favorites/sync", json={"ids": ids[::-1] if i % 2 else ids}, headers=h), range(16)))
        a = list(p.map(lambda i: c.post(f"/api/favorites/{ids[0]}", headers=o), range(8)))
    assert {x.status_code for x in r + a} == {200} and all(x.json()["ids"] == sorted(ids) for x in r)


def test_a_wide_range_is_not_a_warning(c, adm):
    """Half of the median, but a quarter of the neighbours cost the same: nothing odd."""
    h = user(c, "Разброс")
    with session_scope() as s:
        s.query(User).filter(User.id == me(c, h)["id"]).update({"partner": True})
    ids = [live(c, adm, h, price=p, m2=150, rooms=4.0) for p in (300, 300, 300, 300, 700, 700, 800, 900, 900)]
    b = c.get(f"/api/listings/{ids[0]}").json()["bench"]
    assert b["delta"] <= -45 and b["low"] <= 300 and b["verdict"] == "ok"
