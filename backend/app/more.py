"""Kvart: personal feed, visit counters and metrics, reviews of masters, web push, the dinar rate."""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import statistics
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import and_, case, desc, func, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from . import cache
from .api import BEST, TOP, card, current_user, need_admin, need_mod, need_user
from .config import ROOT, SITE_URL
from .db import get_db, session_scope
from .filters import Filters, sql_conditions
from .models import Chat, Event, Listing, Message, Provider, PushSub, Review, ServiceRequest, Setting, User, now

router = APIRouter()
log = logging.getLogger("kvart")


# ----------------------------------------------------------------- the feed

class FeedIn(BaseModel):
    deal: str = "all"                                   # all | rent | sale
    viewed: list[int] = Field(default_factory=list)     # what the person opened, newest first
    liked: list[int] = Field(default_factory=list)
    page: int = 1
    limit: int = 24


def taste(rows: list[Listing], liked: set[int]) -> dict:
    """Districts, sizes and prices the person keeps opening. A favourite counts three times."""
    d: dict = {"districts": {}, "rooms": {}, "prices": {}, "deals": {}}
    for x in rows:
        w = 3 if x.id in liked else 1
        d["deals"][x.deal] = d["deals"].get(x.deal, 0) + w
        if x.district:
            d["districts"][x.district] = d["districts"].get(x.district, 0) + w
        if x.rooms is not None:
            d["rooms"][x.rooms] = d["rooms"].get(x.rooms, 0) + w
        if x.price:
            d["prices"].setdefault(x.deal, []).extend([x.price] * w)
    return d


@router.post("/api/feed")
def feed(body: FeedIn, db: Session = Depends(get_db)):
    """Endless feed. The same signals give the same order, so pages never repeat or skip a flat."""
    L = Listing
    viewed, liked = body.viewed[:60], set(body.liked[:60])
    ids = set(viewed) | liked
    t = taste(list(db.scalars(select(L).where(L.id.in_(ids)))) if ids else [], liked)
    conds = [L.city == "beograd", L.active.is_(True), L.is_canonical.is_(True), L.hidden_reason.is_(None),
             L.deal.in_((body.deal,) if body.deal in ("rent", "sale") else ("rent", "sale")), func.jsonb_array_length(L.photos) > 0]
    score = case((L.id.in_(ids), -20), else_=0) if ids else case((L.id > 0, 0), else_=0)
    top = lambda m, n: [k for k, _ in sorted(m.items(), key=lambda kv: -kv[1])[:n]]    # noqa: E731
    if t["districts"]:
        score = score + case((L.district.in_(top(t["districts"], 3)), 3), else_=0)
    if t["rooms"]:
        score = score + case((L.rooms.in_(top(t["rooms"], 2)), 2), else_=0)
    for deal, p in t["prices"].items():
        m = statistics.median(p)
        score = score + case((and_(L.deal == deal, L.price.between(m * 0.7, m * 1.25)), 2), else_=0)
    rn = func.row_number().over(partition_by=L.deal, order_by=[TOP, desc(score), BEST, desc(L.id)])
    q = select(L.id, L.deal, rn.label("rn")).where(*conds).subquery()
    # rent and sale are mixed in the proportion the person looks at them (two to one for a newcomer)
    r, s = t["deals"].get("rent", 0) + 2, t["deals"].get("sale", 0) + 1
    order = case((q.c.deal == "rent", q.c.rn * 1.0 / r), else_=q.c.rn * 1.0 / s)
    n = max(1, min(body.limit, 48))
    page = max(1, min(body.page, 2000))
    total = db.scalar(select(func.count()).select_from(L).where(*conds)) or 0
    order_ids = list(db.scalars(select(q.c.id).order_by(order, desc(q.c.id)).offset((page - 1) * n).limit(n)))
    rows = {x.id: x for x in db.scalars(select(L).where(L.id.in_(order_ids)))} if order_ids else {}
    return {"items": [card(rows[i]) for i in order_ids if i in rows], "total": total, "pages": (total + n - 1) // n,
            "personal": bool(ids)}


# ----------------------------------------------------------------- counters and metrics

KINDS = ("open", "search", "view", "contact")


class Hit(BaseModel):
    who: str
    kind: str


@router.post("/api/hit")
def hit(body: Hit, req: Request, db: Session = Depends(get_db)):
    """A random id made in the browser, no name, no address: enough to count people per day."""
    from .kvart import ip_of, limit
    if body.kind not in KINDS or not (8 <= len(body.who) <= 32 and body.who.isalnum()):
        raise HTTPException(400)
    limit("hit:" + ip_of(req), 240, 60)
    q = insert(Event).values(day=date.today(), kind=body.kind, who=body.who, n=1)
    db.execute(q.on_conflict_do_update(index_elements=["day", "kind", "who"], set_={"n": Event.n + 1}))
    db.commit()
    return {"ok": True}


@router.get("/api/admin/metrics")
def metrics(days: int = 30, admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    days = 7 if days <= 7 else 30 if days <= 30 else 90
    start = date.today() - timedelta(days=days - 1)
    by = {start + timedelta(days=i): {"visitors": 0, "views": 0, "contacts": 0, "users": 0, "listings": 0, "messages": 0} for i in range(days)}
    name = {"open": "visitors", "view": "views", "contact": "contacts"}
    for d, k, people in db.execute(select(Event.day, Event.kind, func.count()).where(Event.day >= start).group_by(Event.day, Event.kind)):
        if k in name and d in by:
            by[d][name[k]] = people
    for key, col, *w in (("users", User.created_at), ("messages", Message.created_at), ("listings", Listing.first_seen, Listing.source == "user")):
        for d, c in db.execute(select(func.date(col), func.count()).where(func.date(col) >= start, *w).group_by(func.date(col))):
            if d in by:
                by[d][key] = c
    uniq = dict(db.execute(select(Event.kind, func.count(func.distinct(Event.who))).where(Event.day >= start).group_by(Event.kind)).all())
    # came for the first time at least a week ago, and came again within the next 7 days
    back = db.execute(text("""WITH f AS (SELECT who, min(day) d FROM events WHERE kind = 'open' GROUP BY who)
        SELECT count(*), count(*) FILTER (WHERE EXISTS (SELECT 1 FROM events e WHERE e.kind = 'open' AND e.who = f.who AND e.day > f.d AND e.day <= f.d + 7))
        FROM f WHERE f.d >= :s AND f.d <= :e"""), {"s": start - timedelta(days=7), "e": date.today() - timedelta(days=7)}).one()
    wait = db.scalar(text("""SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM posted_at - first_seen) / 3600)
        FROM listings WHERE source = 'user' AND status = 'active' AND posted_at > first_seen AND first_seen >= :s"""), {"s": start})
    return {"days": [{"day": d.isoformat(), **v} for d, v in by.items()],
            "funnel": {k: uniq.get(k, 0) for k in KINDS}, "returned": back[1], "new_week_ago": back[0],
            "moderation_hours": round(wait, 1) if wait is not None else None}


# ----------------------------------------------------------------- reviews of masters

def ratings(db: Session, pids: list[int]) -> dict[int, tuple[float, int]]:
    if not pids:
        return {}
    return {p: (round(float(a), 1), n) for p, a, n in db.execute(
        select(Review.provider_id, func.avg(Review.stars), func.count()).where(Review.provider_id.in_(pids)).group_by(Review.provider_id))}


def worked_together(db: Session, p: Provider, uid: int) -> bool:
    """Only people who really talked with the master may rate him: both sides wrote in the same chat."""
    if uid == p.user_id:
        return False
    chats = db.scalars(select(Chat.id).outerjoin(ServiceRequest, and_(Chat.topic == "request", ServiceRequest.id == Chat.topic_id)).where(or_(
        and_(Chat.topic == "provider", Chat.topic_id == p.id, Chat.guest_id == uid),
        and_(Chat.topic == "request", Chat.host_id == uid, Chat.guest_id == p.user_id, ServiceRequest.category == p.category)))).all()
    for c in chats:
        if len(set(db.scalars(select(Message.sender_id).where(Message.chat_id == c).distinct()))) == 2:
            return True
    return False


def _provider(db: Session, pid: int) -> Provider:
    p = db.get(Provider, pid)
    if not p or p.status != "active":
        raise HTTPException(404)
    return p


@router.get("/api/providers/{pid}/reviews")
def reviews(pid: int, user: User | None = Depends(current_user), db: Session = Depends(get_db)):
    p = _provider(db, pid)
    rows = db.execute(select(Review, User).outerjoin(User, User.id == Review.user_id).where(Review.provider_id == pid).order_by(desc(Review.created_at)).limit(200)).all()
    avg, n = ratings(db, [pid]).get(pid, (None, 0))
    return {"items": [{"id": r.id, "stars": r.stars, "text": r.text, "by": (u.name if u else None) or "Пользователь", "at": r.created_at.isoformat(),
                       "mine": bool(user and r.user_id == user.id)} for r, u in rows],
            "avg": avg, "n": n, "can": bool(user and worked_together(db, p, user.id))}


class ReviewIn(BaseModel):
    stars: int
    text: str = ""


@router.post("/api/providers/{pid}/reviews")
def review_save(pid: int, body: ReviewIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    from .kvart import add_notice, limit
    p = _provider(db, pid)
    if not 1 <= body.stars <= 5:
        raise HTTPException(400, "fields")
    if not worked_together(db, p, user.id):
        raise HTTPException(403, "review")
    limit(f"review:{user.id}", 20, 86400)
    q = insert(Review).values(provider_id=pid, user_id=user.id, stars=body.stars, text=body.text.strip()[:1000] or None, created_at=now())
    db.execute(q.on_conflict_do_update(index_elements=["provider_id", "user_id"], set_={"stars": q.excluded.stars, "text": q.excluded.text, "created_at": q.excluded.created_at}))
    add_notice(db, p.user_id, "service", ("Новый отзыв: {} из 5", body.stars), body.text.strip()[:200], f"/services/{p.category}")
    db.commit()
    return {"ok": True}


@router.delete("/api/reviews/{rid}")
def review_delete(rid: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    from .api import is_mod
    r = db.get(Review, rid)
    if not r or (r.user_id != user.id and not is_mod(user)):
        raise HTTPException(404)
    db.delete(r)
    db.commit()
    return {"ok": True}


# ----------------------------------------------------------------- web push

KEY_FILE = ROOT / ".vapid.pem"
_pool = ThreadPoolExecutor(3, thread_name_prefix="push")
# the browser makers' push servers; nothing else is ever called, whatever address a client sends
PUSH_HOSTS = ("fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com")
PUSH_TAILS = (".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com")


def vapid():
    from py_vapid import Vapid02
    if not KEY_FILE.exists():
        v = Vapid02()
        v.generate_keys()
        try:
            fd = os.open(KEY_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(v.private_pem())
        except FileExistsError:     # the other worker was first
            pass
    return Vapid02.from_file(str(KEY_FILE))


def public_key() -> str:
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
    raw = vapid().public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


@router.get("/api/push/key")
def push_key():
    return {"key": public_key()}


class SubIn(BaseModel):
    endpoint: str
    p256dh: str
    auth: str


def good_endpoint(u: str) -> bool:
    try:
        s = urlsplit(u)
        return s.scheme == "https" and s.port in (None, 443) and not s.username and len(u) <= 1000 and \
            ((s.hostname or "") in PUSH_HOSTS or (s.hostname or "").endswith(PUSH_TAILS))
    except ValueError:
        return False


@router.post("/api/push")
def push_on(body: SubIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    if not good_endpoint(body.endpoint) or len(body.p256dh) > 200 or len(body.auth) > 100:
        raise HTTPException(400)
    q = insert(PushSub).values(endpoint=body.endpoint, user_id=user.id, p256dh=body.p256dh, auth=body.auth, created_at=now())
    db.execute(q.on_conflict_do_update(index_elements=["endpoint"], set_={"user_id": user.id, "p256dh": body.p256dh, "auth": body.auth}))
    old = db.scalars(select(PushSub).where(PushSub.user_id == user.id).order_by(desc(PushSub.created_at)).offset(8)).all()
    for x in old:
        db.delete(x)
    db.commit()
    return {"ok": True}


class SubOff(BaseModel):
    endpoint: str


@router.post("/api/push/off")
def push_off(body: SubOff, user: User = Depends(need_user), db: Session = Depends(get_db)):
    db.execute(PushSub.__table__.delete().where(PushSub.endpoint == body.endpoint, PushSub.user_id == user.id))
    db.commit()
    return {"ok": True}


def _send(uid: int, payload: dict):
    try:
        with session_scope() as s:
            subs = [(x.endpoint, x.p256dh, x.auth) for x in s.scalars(select(PushSub).where(PushSub.user_id == uid))]
        if not subs:
            return
        from pywebpush import WebPushException, webpush
        key, gone = vapid(), []
        for endpoint, p256dh, auth in subs:
            try:
                webpush({"endpoint": endpoint, "keys": {"p256dh": p256dh, "auth": auth}}, json.dumps(payload, ensure_ascii=False), vapid_private_key=key,
                        vapid_claims={"sub": SITE_URL if SITE_URL.startswith("https") else "https://example.com"}, ttl=86400, timeout=10)
            except WebPushException as e:
                if e.response is not None and e.response.status_code in (404, 410):
                    gone.append(endpoint)
                else:
                    log.warning("push: %s", str(e)[:200])
        if gone:
            with session_scope() as s:
                s.execute(PushSub.__table__.delete().where(PushSub.endpoint.in_(gone)))
    except Exception as e:      # a push must never break what caused it
        log.warning("push: %s", str(e)[:200])


def push(uid: int, title: str, body: str | None = None, link: str | None = None):
    _pool.submit(_send, uid, {"title": title[:120], "body": (body or "")[:240], "url": link or "/notices"})


# ----------------------------------------------------------------- euro to dinar

DEFAULT_RATE = 117.2


def eur_rsd(db: Session) -> float:
    s = db.get(Setting, "eur_rsd")
    return s.value if s else DEFAULT_RATE


def refresh_rate() -> float | None:
    """National Bank middle rate; a second free source if the first one is down. Nonsense is ignored."""
    for url, pick in (("https://kurs.resenje.org/api/v1/currencies/eur/rates/today", lambda d: d["exchange_middle"]),
                      ("https://open.er-api.com/v6/latest/EUR", lambda d: d["rates"]["RSD"])):
        try:
            v = float(pick(httpx.get(url, timeout=10, follow_redirects=True).json()))
            if 90 < v < 160:
                with session_scope() as s:
                    s.merge(Setting(key="eur_rsd", value=round(v, 4)))
                return v
        except Exception as e:
            log.warning("rate %s: %s", urlsplit(url).hostname, str(e)[:120])
    return None


# ----------------------------------------------------------------- the home page

class HomeIn(BaseModel):
    filters: Filters = Filters()
    limit: int = Field(24, ge=1, le=60)


@router.post("/api/home")
def home(body: HomeIn, db: Session = Depends(get_db)):
    """One answer for the whole screen: how many flats and the best of them for the list and the map."""
    conds = sql_conditions(body.filters)
    pick = select(Listing).where(*conds).order_by(TOP, BEST, desc(Listing.id)).limit(body.limit * 2)
    total = db.scalar(select(func.count()).select_from(Listing).where(*conds)) or 0
    items, seen = [], {}
    for x in db.scalars(pick):
        h = next((p.get("h") for p in x.photo_qa or [] if p["u"] == (x.photos or [None])[0]), None)
        same = seen.setdefault(_shape(x) or x.id, [])
        if any(not h or not o or (int(h, 16) ^ int(o, 16)).bit_count() <= 4 for o in same):
            continue
        same.append(h)
        items.append(x)
    items = items[:body.limit]
    # big, top: pages opened before 2.01.2027 still look for them
    return {"total": total, "big": None, "top": [], "items": [card(x) for x in items]}


def _shape(x: Listing) -> tuple | None:
    """With all of this the same and no photos to tell them apart, two flats are one flat posted twice: on the home page it stands once."""
    return (x.price, x.m2, x.rooms, x.district) if x.price and x.m2 and x.district else None


def _cover(x: Listing) -> tuple[int, list[str], str | None]:
    """How good the flat is for a row (0: a room was found, 1: nobody has looked yet, 2: only the house, a door or a bathroom), photos with the room first, its print."""
    qa = {p["u"]: p for p in x.photo_qa or []}
    photos = list(x.photos or [])
    room = next((u for u in photos[:8] if (p := qa.get(u)) and p.get("r") == "room" and p["k"] == "photo" and p["s"] >= 50), None)
    if room:
        photos.remove(room)
        photos.insert(0, room)
    known = any(p.get("r") for p in qa.values())
    return 0 if room else 2 if known else 1, photos, (qa.get(photos[0]) or {}).get("h") if photos else None


CENTER = ["Vračar", "Stari grad"]


@router.get("/api/home/rows")
def home_rows(deal: str = "rent", db: Session = Depends(get_db)):
    """Rows of the home page. A flat and a picture stand there once; the best photos first."""
    deal = "sale" if deal == "sale" else "rent"
    if hit := cache.get(f"home-rows:{deal}"):
        return hit
    L = Listing
    base = [*sql_conditions(Filters(deal=deal)), L.price.is_not(None), func.jsonb_array_length(L.photos) > 0,
            or_(L.market_delta.is_(None), L.market_delta > -45)]      # half the usual price is a mistake or a trap
    used: set[int] = set()
    urls: set[str] = set()
    shapes: set[tuple] = set()
    prints: list[int] = []

    def take(*more, checked: bool = True) -> list[dict]:
        pool = [(x, *_cover(x)) for x in db.scalars(select(L).where(*base, L.photo_ok.is_(True) if checked else L.photo_ok.is_(None), *more).order_by(L.qscore.desc().nulls_last(), BEST, desc(L.id)).limit(200)) if x.id not in used]
        out = []
        good = [c for c in pool if c[1] < 2]
        new: list[tuple[int, str, int | None]] = []
        mine: set[tuple] = set()
        for x, _, photos, h in sorted(good or pool, key=lambda c: c[1]):      # the sort keeps the order inside each kind
            bits = int(h, 16) if h else None
            if photos[0] in urls or any(u == photos[0] for _, u, _ in new) or (k := bits is None and _shape(x)) and k in shapes:
                continue
            if bits is not None and any((bits ^ b).bit_count() <= 4 for b in [*prints, *(n for *_, n in new if n is not None)]):
                continue
            new.append((x.id, photos[0], bits))
            if k:
                mine.add(k)
                shapes.add(k)
            out.append({**card(x), "photos": photos[:8]})
            if len(out) == 10:
                break
        if used and len(out) < 4:      # a short row is not shown, its flats stay free for the next one
            shapes.difference_update(mine)
            return []
        for i, u, b in new:
            used.add(i)
            urls.add(u)
            if b is not None:
                prints.append(b)
        return out

    # right after a big crawl nobody may have looked at the photos yet: better such flats than no rows
    ok = db.scalar(select(L.id).where(*base, L.photo_ok.is_(True)).limit(1)) is not None
    rows = [("best", take(checked=ok))]
    if deal == "rent":
        rows += [("center", take(L.district.in_(CENTER), checked=ok)), ("cheap", take(L.price <= 700, checked=ok))]
    res = {"rows": [{"id": k, "items": l} for k, l in rows if l]}
    if res["rows"]:
        cache.put(f"home-rows:{deal}", res, 120)
    return res


@router.get("/api/listings/{lid}/edge")
def photo_edge(lid: int, n: int = 0, db: Session = Depends(get_db)):
    """The colour above a photo on the page of a flat. The browser cannot read it from the pictures of other sites."""
    from . import photoqa
    x = db.get(Listing, lid)
    photos = list(x.photos or []) if x else []
    if not 0 <= n < len(photos):
        raise HTTPException(404)
    u = photos[n]
    db.close()      # the picture may take seconds, the connection is not held for it
    key = "edge:" + hashlib.md5(u.encode()).hexdigest()
    if hit := cache.get(key):
        return hit
    im, _ = photoqa._load(u)
    try:
        res = {"color": photoqa.top_color(im) if im else None}
    except Exception:
        res = {"color": None}
    cache.put(key, res, 30 * 86400 if res["color"] else 300)
    return res


@router.get("/api/home/prices")
def home_prices(deal: str = "rent", q: str = "", db: Session = Depends(get_db)):
    """All flats in short (district, price, rooms): the search window on a phone counts by itself while a finger leads the slider.
    The same conditions as in the search. `from`: a price under a third of the usual one is a typing mistake or a trap."""
    deal, q = "sale" if deal == "sale" else "rent", q.strip()[:80]
    key = f"home-prices:{deal}:{hashlib.md5(q.encode()).hexdigest()}"
    if hit := cache.get(key):
        return hit
    rows = db.execute(select(Listing.district, Listing.price, Listing.rooms).where(*sql_conditions(Filters(deal=deal, q=q)))).all()
    by: dict[str, list] = {}
    for d, p, _ in rows:
        if d:
            by.setdefault(d, []).append(p)
    names = sorted(by, key=lambda d: (-len(by[d]), d))
    at = {d: i for i, d in enumerate(names)}
    low = []
    for d in names:
        paid = sorted(p for p in by[d] if p)
        low.append(next(p for p in paid if p >= statistics.median(paid) * 0.3) if paid else None)
    res = {"areas": names, "from": low, "flats": [[at.get(d, -1), p, r] for d, p, r in rows]}
    cache.put(key, res, 60)
    return res


@router.get("/api/home/areas")
def home_areas(deal: str = "rent", db: Session = Depends(get_db)):
    """Districts of Belgrade with flats: how many and from what price. A price under a third of the usual one is a typing mistake or a trap."""
    by: dict[str, list] = {}
    for d, p in db.execute(select(Listing.district, Listing.price).where(*sql_conditions(Filters(deal=deal)), Listing.district.is_not(None))):
        by.setdefault(d, []).append(p)
    out = []
    for d, l in by.items():
        paid = sorted(p for p in l if p)
        if paid:
            out.append({"district": d, "n": len(l), "from": next(p for p in paid if p >= statistics.median(paid) * 0.3)})
    return {"items": sorted(out, key=lambda x: -x["n"])[:8]}
