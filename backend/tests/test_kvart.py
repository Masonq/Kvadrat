"""End-to-end checks of accounts, chats, services and moderation. Needs a scratch database: TEST_DATABASE_URL."""
import io
import os
import uuid

import pytest

URL = os.environ.get("TEST_DATABASE_URL")
if not URL:
    pytest.skip("no TEST_DATABASE_URL", allow_module_level=True)

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402


from app.api import app  # noqa: E402
from app import kvart  # noqa: E402
from app.db import Base, engine  # noqa: E402


@pytest.fixture(scope="module")
def c():
    Base.metadata.drop_all(engine)
    with TestClient(app) as cl:
        yield cl


def user(c, name):
    kvart._hits.clear()
    r = c.post("/api/auth/register", json={"email": f"{uuid.uuid4().hex[:8]}@test.rs", "password": "password1", "name": name, "agree": True})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def photos(c, h, n=3):
    out = []
    for i in range(n):
        b = io.BytesIO()
        Image.frombytes("RGB", (8, 8), os.urandom(192)).resize((800, 600), Image.NEAREST).save(b, "JPEG")
        out.append(c.post("/api/upload", files={"file": ("a.jpg", b.getvalue(), "image/jpeg")}, headers=h).json()["url"])
    return out


def flat(c, h, **kw):
    body = {"deal": "rent", "city": "beograd", "address": "Kralja Petra 1", "lat": 44.8195, "lng": 20.459, "price": 450, "m2": 35, "rooms": 1.0,
            "photos": photos(c, h), "contacts": {"phone": "+381601234567"}, "description": "Светлая квартира в центре города, рядом парк, магазины и остановка трамвая."}
    return c.post("/api/my/listings", json={**body, "contacts": {"phone": f"+3816{uuid.uuid4().int % 10**8:08d}"}, **kw}, headers=h)


def test_register_rules(c):
    kvart._hits.clear()
    ok = {"email": "a@test.rs", "password": "password1", "name": "Анна", "agree": True}
    assert c.post("/api/auth/register", json={**ok, "agree": False}).status_code == 400
    assert c.post("/api/auth/register", json={**ok, "password": "short"}).status_code == 400
    assert c.post("/api/auth/register", json={**ok, "email": "nope"}).status_code == 400
    assert c.post("/api/auth/register", json=ok).status_code == 200
    assert c.post("/api/auth/register", json={**ok, "email": "A@test.rs "}).status_code == 409
    assert c.post("/api/auth/login", json={"email": "A@test.rs", "password": "password1"}).status_code == 200
    assert c.post("/api/auth/login", json={"email": "a@test.rs", "password": "password2"}).status_code == 401


def test_login_guessing_is_limited(c):
    kvart._hits.clear()
    codes = [c.post("/api/auth/login", json={"email": "a@test.rs", "password": f"bad{i}"}).status_code for i in range(12)]
    assert codes[-1] == 429
    kvart._hits.clear()


def test_admin_code_works_without_an_account(c):
    kvart._hits.clear()
    assert c.post("/api/auth/admin", json={"code": "wrong"}).status_code == 403
    r = c.post("/api/auth/admin", json={"code": " ADMIN_CODE=test-admin-code-123\n"}).json()
    h = {"Authorization": "Bearer " + r["token"]}
    for p in ("panel", "queue?show=wait", "queue?show=old", "queue?show=reports", "queue?show=parsed", "providers", "requests", "users", "settings"):
        assert c.get("/api/admin/" + p, headers=h).status_code == 200, p
    again = c.post("/api/auth/admin", json={"code": "test-admin-code-123"}).json()
    assert again["user"]["id"] == r["user"]["id"]


def test_flat_moderation_and_chat(c):
    owner, guest, stranger, adm = (user(c, n) for n in ("Хозяин", "Гость", "Чужой", "Админ"))
    assert c.get("/api/admin/panel", headers=adm).status_code == 403
    assert c.post("/api/auth/admin", json={"code": "wrong"}, headers=adm).status_code == 403
    assert c.post("/api/auth/admin", json={"code": "test-admin-code-123"}, headers=adm).json()["user"]["admin"]
    assert flat(c, owner, photos=[]).status_code == 400
    r = flat(c, owner)
    assert r.status_code == 200, r.text
    lid = r.json()["id"]
    assert r.json()["status"] == "pending"
    # hidden from everybody but the owner and admins until checked
    assert c.get(f"/api/listings/{lid}").status_code == 404
    assert c.get(f"/api/listings/{lid}", headers=guest).status_code == 404
    assert c.get(f"/api/listings/{lid}", headers=owner).status_code == 200
    assert c.post("/api/chats", json={"topic": "listing", "id": lid}, headers=guest).status_code == 404
    assert c.post(f"/api/admin/moderation/{lid}", json={"action": "approve"}, headers=guest).status_code == 403
    assert c.post(f"/api/admin/moderation/{lid}", json={"action": "approve"}, headers=adm).status_code == 200
    assert c.get("/api/badges", headers=owner).json()["notices"] == 1
    assert c.post("/api/search", json={"filters": {"deal": "rent"}}).json()["total"] == 1
    # chat
    assert c.post("/api/chats", json={"topic": "listing", "id": lid}, headers=owner).status_code == 400
    cid = c.post("/api/chats", json={"topic": "listing", "id": lid}, headers=guest).json()["id"]
    assert cid == c.post("/api/chats", json={"topic": "listing", "id": lid}, headers=guest).json()["id"]
    m = {"client_id": "abcdef123", "text": "Здравствуйте!"}
    a = c.post(f"/api/chats/{cid}", json=m, headers=guest).json()
    assert a["id"] == c.post(f"/api/chats/{cid}", json=m, headers=guest).json()["id"]      # resend is not a duplicate
    assert c.get(f"/api/chats/{cid}", headers=stranger).status_code == 404
    assert c.post(f"/api/chats/{cid}", json=m, headers=stranger).status_code == 404
    assert c.get("/api/badges", headers=owner).json()["chats"] == 1
    d = c.get(f"/api/chats/{cid}", headers=owner).json()
    assert [x["text"] for x in d["messages"]] == ["Здравствуйте!"] and not d["messages"][0]["mine"]
    assert c.get("/api/badges", headers=owner).json()["chats"] == 0
    assert c.post(f"/api/chats/{cid}/block", headers=owner).json()["blocked"]
    assert c.post(f"/api/chats/{cid}", json={"client_id": "abcdef999", "text": "Ау"}, headers=guest).status_code == 403
    # reject
    r2 = flat(c, guest).json()["id"]
    c.post(f"/api/admin/moderation/{r2}", json={"action": "reject", "reason": "Чужие фото"}, headers=adm)
    assert c.get("/api/notices", headers=guest).json()["items"][0]["text"] == "Чужие фото"
    # deleting the account removes the flat and the contacts
    assert c.delete("/api/account", headers=owner).status_code == 200
    assert c.post("/api/search", json={"filters": {"deal": "rent"}}).json()["total"] == 0
    assert c.get("/api/chats", headers=guest).json()["items"] == []


def test_active_limit(c):
    h = user(c, "Много")
    codes = [flat(c, h).status_code for _ in range(6)]
    assert codes == [200] * 5 + [402]


def test_services(c):
    master, client, adm = (user(c, n) for n in ("Мастер", "Клиент", "Админ"))
    c.post("/api/auth/admin", json={"code": "test-admin-code-123"}, headers=adm)
    card = {"category": "plumber", "name": "Андрей", "about": "Чиню краны, ставлю сантехнику, работаю аккуратно"}
    pid = c.post("/api/services/provider", json=card, headers=master).json()["id"]
    assert c.get("/api/services/plumber").json()["items"] == []
    c.post(f"/api/admin/providers/{pid}", json={"action": "approve"}, headers=adm)
    assert len(c.get("/api/services/plumber").json()["items"]) == 1
    r = c.post("/api/services/request", json={"category": "plumber", "text": "Течёт кран на кухне"}, headers=client).json()
    assert r["masters"] == 1
    assert len(c.get("/api/services/mine", headers=master).json()["inbox"]) == 1
    assert c.post("/api/chats", json={"topic": "request", "id": r["id"]}, headers=master).status_code == 200
    assert c.post("/api/chats", json={"topic": "request", "id": r["id"]}, headers=user(c, "Не мастер")).status_code == 403
    c.post(f"/api/services/request/{r['id']}/close", headers=client)
    assert c.get("/api/services/mine", headers=master).json()["inbox"] == []


def test_ban_closes_everything(c):
    bad, adm = user(c, "Плохой"), user(c, "Админ")
    c.post("/api/auth/admin", json={"code": "test-admin-code-123"}, headers=adm)
    uid = c.get("/api/me", headers=bad).json()["user"]["id"]
    assert c.post(f"/api/admin/users/{uid}", json={"action": "ban"}, headers=adm).status_code == 200
    assert c.get("/api/profile", headers=bad).status_code == 401


def test_duplicates_and_thresholds(c):
    a, b, adm = user(c, "Первый"), user(c, "Второй"), user(c, "Админ")
    c.post("/api/auth/admin", json={"code": "test-admin-code-123"}, headers=adm)
    kw = {"address": "Njegoševa 12", "lat": 44.803, "lng": 20.47, "price": 777, "m2": 61, "deal": "rent"}
    x = flat(c, a, **kw).json()["id"]
    y = flat(c, b, **kw).json()["id"]          # same place, same size: a hard match
    z = flat(c, b, **{**kw, "address": "Bulevar oslobođenja 5", "lat": 44.79, "description": "Совсем другой текст: тихий двор, новая кухня, вид на город и парковка."}).json()["id"]
    q = {i["id"]: i for i in c.get("/api/admin/queue", headers=adm).json()["items"]}
    assert "Почти наверняка дубликат" in q[y]["warnings"] and q[y]["dups"][0]["other"]["id"] == x
    assert not q[z]["dups"], q[z]["dups"]
    assert "Мало описания" in q[x]["warnings"]
    assert c.post(f"/api/admin/moderation/{z}", json={"action": "reject"}, headers=adm).status_code == 400    # a reason is required
    assert c.post(f"/api/admin/dups/{q[y]['dups'][0]['id']}", json={"same": True}, headers=adm).status_code == 200
    assert c.get(f"/api/listings/{y}", headers=b).json()["status"] == "rejected"
    r = c.post("/api/admin/settings", json={"values": {"short_text": 60}}, headers=adm).json()
    assert r["decisions"]["same"] == 1
    q = {i["id"]: i for i in c.get("/api/admin/queue", headers=adm).json()["items"]}
    assert "Мало описания" not in q[x]["warnings"]
    assert c.post("/api/admin/settings", json={"values": {"short_text": 5}}, headers=adm).status_code == 400


def test_form_rules_and_filters(c):
    h, adm = user(c, "Хозяйка"), user(c, "Админ")
    c.post("/api/auth/admin", json={"code": "test-admin-code-123"}, headers=adm)
    assert flat(c, h, description="Коротко").status_code == 400
    assert flat(c, h, m2=9).status_code == 400
    i = flat(c, h, deal="sale", price=99000, elevator=True).json()["id"]
    c.post(f"/api/admin/moderation/{i}", json={"action": "approve"}, headers=adm)
    n = lambda **f: c.post("/api/count", json={"filters": {"deal": "sale", **f}}).json()["total"]
    assert n(amenities=["elevator"], direct=True, with_photo=True) == 1
    assert n(amenities=["elevator", "ac"]) == 0


def admin(c):
    h = user(c, "Админ")
    c.post("/api/auth/admin", json={"code": "test-admin-code-123"}, headers=h)
    return h


def test_feed_is_endless_personal_and_never_repeats(c):
    from app.db import session_scope
    from app.models import Listing
    with session_scope() as s:
        for i in range(70):
            s.add(Listing(source="t", source_id=f"feed{i}", url="x", deal="sale" if i % 3 == 0 else "rent", city="beograd", district="Zemun" if i % 5 == 0 else "Vračar",
                          price=90000 if i % 3 == 0 else 500, m2=40, rooms=1.0, photos=["/a.webp"], active=True, is_canonical=True))
    got, page, first = [], 1, None
    while True:
        r = c.post("/api/feed", json={"page": page, "limit": 20}).json()
        first = first or r
        got += [x["id"] for x in r["items"]]
        if page >= r["pages"]:
            break
        page += 1
    assert len(got) == len(set(got)) == first["total"] >= 70
    assert {x["deal"] for x in first["items"]} == {"rent", "sale"}
    assert {x["deal"] for x in c.post("/api/feed", json={"deal": "sale"}).json()["items"]} == {"sale"}
    rent = c.post("/api/search", json={"filters": {"deal": "rent", "districts": ["Zemun"]}, "limit": 60}).json()["items"]
    r = c.post("/api/feed", json={"deal": "rent", "liked": [rent[0]["id"]], "viewed": [rent[1]["id"]], "limit": 5}).json()
    assert r["personal"] and {x["district"] for x in r["items"]} == {"Zemun"}
    assert not {rent[0]["id"], rent[1]["id"]} & {x["id"] for x in r["items"]}     # what was already opened goes to the end


def test_reviews_only_after_a_real_talk(c):
    master, client, other, adm = user(c, "Мастер"), user(c, "Клиент"), user(c, "Чужой"), admin(c)
    pid = c.post("/api/services/provider", json={"category": "painter", "name": "Пётр", "about": "Крашу стены аккуратно и быстро"}, headers=master).json()["id"]
    c.post(f"/api/admin/providers/{pid}", json={"action": "approve"}, headers=adm)
    u = f"/api/providers/{pid}/reviews"
    assert c.post(u, json={"stars": 5}, headers=other).status_code == 403
    chat = c.post("/api/chats", json={"topic": "provider", "id": pid}, headers=client).json()["id"]
    c.post(f"/api/chats/{chat}", json={"client_id": "r1-000001", "text": "Здравствуйте"}, headers=client)
    assert c.post(u, json={"stars": 5}, headers=client).status_code == 403          # the master has not answered yet
    c.post(f"/api/chats/{chat}", json={"client_id": "r1-000002", "text": "Добрый день"}, headers=master)
    assert c.post(u, json={"stars": 9}, headers=client).status_code == 400
    assert c.post(u, json={"stars": 4, "text": "Хорошо"}, headers=client).status_code == 200
    assert c.post(u, json={"stars": 5, "text": "Отлично"}, headers=client).status_code == 200    # the second one replaces the first
    assert c.post(u, json={"stars": 5}, headers=master).status_code == 403
    r = c.get(u, headers=client).json()
    assert (r["avg"], r["n"], r["can"], r["items"][0]["mine"]) == (5.0, 1, True, True)
    assert c.get("/api/services/painter").json()["items"][0]["avg"] == 5.0
    assert c.delete(f"/api/reviews/{r['items'][0]['id']}", headers=other).status_code == 404
    assert c.delete(f"/api/reviews/{r['items'][0]['id']}", headers=adm).status_code == 200


def test_moderator_sees_only_moderation(c):
    m, adm, own = user(c, "Модератор"), admin(c), user(c, "Хозяин")
    uid = c.get("/api/me", headers=m).json()["user"]["id"]
    assert c.get("/api/admin/queue", headers=m).status_code == 403
    assert c.post(f"/api/admin/users/{uid}", json={"action": "mod"}, headers=adm).status_code == 200
    lid = flat(c, own).json()["id"]
    for p in ("queue", "panel", "providers"):
        assert c.get("/api/admin/" + p, headers=m).status_code == 200, p
    for p in ("users", "settings", "metrics", "requests"):
        assert c.get("/api/admin/" + p, headers=m).status_code == 403, p
    assert c.post(f"/api/admin/users/{uid}", json={"action": "ban"}, headers=m).status_code == 403
    assert c.post(f"/api/admin/moderation/{lid}", json={"action": "ban"}, headers=m).status_code == 403
    assert c.post(f"/api/admin/moderation/{lid}", json={"action": "approve"}, headers=m).status_code == 200


def test_metrics(c):
    kvart._hits.clear()
    for who in ("a" * 16, "a" * 16, "b" * 16):
        assert c.post("/api/hit", json={"who": who, "kind": "open"}).status_code == 200
    c.post("/api/hit", json={"who": "a" * 16, "kind": "contact"})
    assert c.post("/api/hit", json={"who": "a" * 16, "kind": "hack"}).status_code == 400
    r = c.get("/api/admin/metrics?days=7", headers=admin(c)).json()
    assert r["funnel"] == {"open": 2, "search": 0, "view": 0, "contact": 1}
    assert len(r["days"]) == 7 and r["days"][-1]["visitors"] == 2 and r["days"][-1]["users"] > 0


def test_push_addresses(c, monkeypatch, tmp_path):
    from app import more
    monkeypatch.setattr(more, "KEY_FILE", tmp_path / "k.pem")
    k = c.get("/api/push/key").json()["key"]
    assert len(k) == 87 and k == c.get("/api/push/key").json()["key"]
    h = user(c, "Пуш")
    ok = {"endpoint": "https://fcm.googleapis.com/fcm/send/abc", "p256dh": "x" * 87, "auth": "y" * 22}
    assert c.post("/api/push", json=ok, headers=h).status_code == 200
    for bad in ("http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://fcm.googleapis.com.evil.rs/x", "https://a@fcm.googleapis.com/x", "https://evilpush.apple.com/x"):
        assert c.post("/api/push", json={**ok, "endpoint": bad}, headers=h).status_code == 400, bad
    assert c.post("/api/push/off", json={"endpoint": ok["endpoint"]}, headers=h).status_code == 200


def test_push_is_encrypted_and_dead_browsers_are_forgotten(c, monkeypatch, tmp_path):
    import base64
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
    from sqlalchemy import func, select
    from app import more
    from app.db import session_scope
    from app.models import PushSub
    import requests
    monkeypatch.setattr(more, "KEY_FILE", tmp_path / "k.pem")
    b64 = lambda b: base64.urlsafe_b64encode(b).decode().rstrip("=")
    pub = ec.generate_private_key(ec.SECP256R1()).public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    h = user(c, "Пуш2")
    uid = c.get("/api/me", headers=h).json()["user"]["id"]
    c.post("/api/push", json={"endpoint": "https://web.push.apple.com/zz", "p256dh": b64(pub), "auth": b64(b"0" * 16)}, headers=h)
    sent, code = [], [201]

    def post(self, url=None, data=None, headers=None, **kw):
        sent.append((url, data, headers))
        r = requests.Response()
        r.status_code = code[0]
        r._content = b""
        return r
    monkeypatch.setattr(requests.Session, "post", post)
    monkeypatch.setattr(requests, "post", lambda url, **kw: post(None, url, **kw))
    more._send(uid, {"title": "Привет", "body": "Текст", "url": "/"})
    assert len(sent) == 1 and sent[0][0] == "https://web.push.apple.com/zz" and "Привет".encode() not in sent[0][1]
    code[0] = 410
    more._send(uid, {"title": "x"})
    with session_scope() as s:
        assert s.scalar(select(func.count()).select_from(PushSub).where(PushSub.user_id == uid)) == 0


def test_flats_without_an_address_belong_to_their_district(c):
    from app import pipeline
    from app.db import session_scope
    from app.models import Listing
    with session_scope() as s:
        a = Listing(source="tg", source_id="nogeo", url="x", deal="rent", city="beograd", district="Rakovica", price=500, m2=40, photos=["/a.webp"], active=True, is_canonical=True)
        b = Listing(source="tg", source_id="street", url="x", deal="rent", city="beograd", district="Rakovica", lat=44.7401, lng=20.4402, price=510, m2=40, photos=["/a.webp"], active=True, is_canonical=True)
        s.add_all([a, b])
        s.flush()
        pipeline.ensure_point(a)
        ids = a.id, b.id
    p = {x[0]: x for x in c.post("/api/map", json={"filters": {"deal": "rent", "districts": ["Rakovica"]}}).json()["points"]}
    assert (p[ids[0]][5], p[ids[0]][7]) == (False, "Rakovica") and p[ids[1]][5] is True
    assert [c.get(f"/api/listings/{i}").json()["placed"] for i in ids] == [False, True]


def test_home(c):
    from app.db import session_scope
    from app.models import Listing
    kvart._hits.clear()
    h = user(c, "Дом")
    for i in range(4):
        assert flat(c, h, price=600 + i).status_code == 200
    with session_scope() as s:
        for x in s.query(Listing).filter(Listing.source == "user"):
            x.active, x.is_canonical, x.hidden_reason = True, True, None
        total = s.query(Listing).filter(Listing.deal == "rent", Listing.city == "beograd", Listing.active.is_(True), Listing.is_canonical.is_(True), Listing.hidden_reason.is_(None)).count()
        s.add(Listing(source="tg", source_id="trap", url="x", deal="rent", city="beograd", district="Stari grad", price=20, m2=40, photos=[], active=True, is_canonical=True))
    r = c.post("/api/home", json={"filters": {"deal": "rent"}}).json()
    assert r["total"] == total + 1 and len(r["items"]) >= 4
    assert c.post("/api/home", json={"filters": {"deal": "rent", "price_max": 1}}).json() == {"total": 0, "big": None, "top": [], "items": []}
    a = {x["district"]: x for x in c.get("/api/home/areas?deal=rent").json()["items"]}
    assert a["Stari grad"]["from"] > 20 and a["Stari grad"]["n"] >= 4


def test_home_rows(c):
    """Rows of the desktop home page: rooms first, no door or house in the first row, nothing twice, no short rows."""
    from app.db import session_scope
    from app.models import Listing
    from app import cache
    from sqlalchemy import update

    def add(i, **kw):
        l = [f"/r{i}a.webp", f"/r{i}b.webp"]
        mark = kw.pop("r", ("other", "room"))
        h = kw.pop("h", None) or f"{(i * 0x9E3779B97F4A7C15) & (2**64 - 1):016x}"
        s.add(Listing(**{**dict(source="4zida", source_id=f"row{i}", url="x", deal="rent", city="beograd", district="Zemun", price=900, m2=40, photos=l, photo_ok=True, qscore=50 + i,
                                photo_qa=[{"u": u, "s": 90, "k": "photo", "h": h if u == l[1] else f"{i:016x}", **({"r": r} if r else {})} for u, r in zip(l, mark)]), **kw}))
    with session_scope() as s:
        s.execute(update(Listing).values(active=False))
        add(1), add(2), add(3, r=("other", "bath"))
        add(4, photo_ok=None)
        add(5, market_delta=-70.0)
    get = lambda deal="rent": (cache.put(f"home-rows:{deal}", None, 1), c.get(f"/api/home/rows?deal={deal}").json()["rows"])[1]  # noqa: E731
    r = get()
    assert [x["id"] for x in r] == ["best"] and [x["photos"][0] for x in r[0]["items"]] == ["/r2b.webp", "/r1b.webp"]      # the best first, its room in front
    with session_scope() as s:
        for i in range(10, 24):
            add(i)
        add(30, h=f"{(23 * 0x9E3779B97F4A7C15) & (2**64 - 1):016x}")      # the same picture as the 23rd
        for i in range(40, 44):
            add(i, district="Vračar", qscore=1)
        for i in range(50, 53):
            add(i, price=300, qscore=1)
    r = {x["id"]: [y["id"] for y in x["items"]] for x in get()}
    assert set(r) == {"best", "center"} and len(r["best"]) == 10 and len(r["center"]) == 4      # three cheap flats are not a row
    ids = r["best"] + r["center"]
    assert len(set(ids)) == len(ids)
    assert get("sale") == []


def test_old_photos_get_their_mark(c, monkeypatch):
    from app import photoqa
    from app.db import session_scope
    from app.models import Listing
    from sqlalchemy import select, update
    with session_scope() as s:
        s.execute(update(Listing).values(active=False))
        for i, l in ((1, ["/a", "/b", "/c"]), (2, ["/gone"])):
            s.add(Listing(source="4zida", source_id=f"old{i}", url="x", deal="rent", city="beograd", price=900, photos=l, photo_ok=True, photo_qa=[{"u": u, "s": 90, "k": "photo", "h": None} for u in l]))
    monkeypatch.setattr(photoqa.rooms, "ready", lambda: True)
    monkeypatch.setattr(photoqa, "_load", lambda u: (None if u == "/gone" else u, True))
    monkeypatch.setattr(photoqa.rooms, "look", lambda u: "room" if u == "/b" else "other")
    assert photoqa.mark_rooms(50) == 2 and photoqa.mark_rooms(50) == 0
    with session_scope() as s:
        m = {x.source_id: [p.get("r") for p in x.photo_qa] for x in s.scalars(select(Listing).where(Listing.active.is_(True)))}
    assert m == {"old1": ["other", "room", None], "old2": ["?"]}


def test_rooms():
    from app import rooms
    assert rooms.decide({"studio couch": 0.4, "window shade": 0.1}) == "room"
    assert rooms.decide({"bathtub": 0.2, "washbasin": 0.1, "studio couch": 0.1}) == "bath"
    assert rooms.decide({"street sign": 0.1, "prison": 0.1}) == "other" == rooms.decide({"patio": 0.4, "dining table": 0.4})


def test_photos_of_an_old_draft(c):
    from app.api import MEDIA
    kvart._hits.clear()
    h = user(c, "Черновик")
    ph = photos(c, h, 4)
    (MEDIA / ph[1].removeprefix("/media/")).unlink()
    assert c.post("/api/my/photos", json={"photos": ph + ["/media/u/../../x.webp"]}, headers=h).json() == {"gone": [ph[1], "/media/u/../../x.webp"]}
    r = flat(c, h, photos=ph)
    assert r.status_code == 409 and r.json()["detail"] == "photos gone"
    assert flat(c, h, photos=[p for p in ph if p != ph[1]]).status_code == 200


def test_one_flat_posted_twice(c):
    from app import cache, photoqa
    from app.db import session_scope
    from app.models import Listing
    from sqlalchemy import update

    def add(i, h=None, **kw):
        u = [f"/d{i}a", f"/d{i}b"]
        qa = [{"u": x, "s": 90, "k": "photo", "h": y} for x, y in zip(u, h)] if h else None
        x = Listing(**{**dict(source="4zida", source_id=f"twin{i}", url="x", deal="rent", city="beograd", district="Zvezdara", price=250, m2=25, rooms=0.5, photos=u,
                              photo_ok=True if h else None, photo_qa=qa), **kw})
        s.add(x)
        s.flush()
        x.group_id = x.id

    def rows():
        cache.put("home-rows:rent", None, 1)
        return c.get("/api/home/rows?deal=rent").json()["rows"]

    ids = lambda: [x["photos"][0] for x in c.post("/api/home", json={"filters": {"deal": "rent"}}).json()["items"]]  # noqa: E731
    with session_scope() as s:
        s.execute(update(Listing).values(active=False))
        add(1), add(2), add(3, price=300)
    assert len(ids()) == 2 and len(rows()[0]["items"]) == 2      # nobody has looked at the photos: still rows, and the flat stands once
    with session_scope() as s:
        s.execute(update(Listing).values(active=False))
        add(4, ("00000000000000ff", "1234567812345678")), add(5, ("00000000000000fe", "8765432187654321")), add(6, ("ffffffffffffffff", "0f0f0f0f0f0f0f0f")), add(7, ("00000000000000ff", "abcdefabcdefabcd"), price=300)
    assert len(ids()) == 3
    assert photoqa.run(10)["merged"] == 1 and photoqa.run(10)["merged"] == 0
    with session_scope() as s:
        live = [x.source_id for x in s.query(Listing).filter(Listing.active.is_(True), Listing.is_canonical.is_(True))]
    assert len(live) == 3 and {"twin6", "twin7"} < set(live)


def test_colour_above_a_photo(c, monkeypatch):
    from PIL import Image
    from app import photoqa
    from app.db import session_scope
    from app.models import Listing
    im = Image.new("RGB", (400, 200), (10, 20, 200))
    im.paste((200, 100, 50), (0, 0, 400, 30))
    monkeypatch.setattr(photoqa, "_load", lambda u: (im if u == "/edge-a" else None, True))
    with session_scope() as s:
        x = Listing(source="4zida", source_id="edge", url="x", deal="rent", city="beograd", photos=["/edge-a", "/edge-b"])
        s.add(x)
        s.flush()
        i = x.id
    assert c.get(f"/api/listings/{i}/edge").json() == {"color": "#c86432"}
    assert c.get(f"/api/listings/{i}/edge?n=1").json() == {"color": None}
    assert c.get(f"/api/listings/{i}/edge?n=2").status_code == 404


def test_numbers_for_the_search_window(c):
    from app import cache
    from app.db import session_scope
    from app.models import Listing
    from sqlalchemy import update
    with session_scope() as s:
        s.execute(update(Listing).values(active=False))
        for i, (d, p, r, t) in enumerate([("Zemun", 500, 1.0, "glavna"), ("Zemun", 700, 2.5, ""), ("Zemun", 10, 2.0, ""), ("Vračar", 900, 4.5, "glavna"), (None, 600, None, ""), ("Vračar", None, 2.0, "")]):
            s.add(Listing(source="4zida", source_id=f"win{i}", url="x", deal="rent", city="beograd", district=d, price=p, rooms=r, photos=[], search_text=t))
    cache.kept.clear()
    r = c.get("/api/home/prices").json()
    assert r["areas"] == ["Zemun", "Vračar"] and r["from"] == [500, 900] and len(r["flats"]) == 6 and [-1, 600, None] in r["flats"]
    total = c.post("/api/home", json={"filters": {"deal": "rent", "price_max": 800, "rooms": [2, 2.5]}}).json()["total"]
    assert total == sum(1 for _, p, n in r["flats"] if p and p <= 800 and n in (2, 2.5)) == 2
    assert len(c.get("/api/home/prices?q=glavna").json()["flats"]) == 2
    assert c.get("/api/home/prices?deal=sale").json()["flats"] == []
