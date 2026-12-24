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
