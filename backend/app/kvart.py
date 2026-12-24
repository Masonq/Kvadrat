"""Kvart: e-mail accounts, chats, notices, masters and service requests, articles, admin panel data."""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import and_, desc, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import cache, tgapi
from .api import _session_for, card, current_user, is_admin, me_dict, need_admin, need_mod, need_user
from .articles import ARTICLES
from .config import ADMIN_CODE, SITE_URL
from .db import get_db
from .filters import Filters, polygon_ok, sql_conditions
from .say import deep, say
from .models import (AuthSession, Chat, Favorite, Listing, Message, Notice, Provider, Report, SavedSearch,
                     ServiceRequest, User, now)

router = APIRouter()

CATEGORIES = {
    "cleaning": "Уборка", "plumber": "Сантехник", "electrician": "Электрик", "carpenter": "Плотник",
    "painter": "Маляр", "ac": "Кондиционер", "moving": "Переезд", "handyman": "Мастер на час", "other": "Другое",
}


# ----------------------------------------------------------------- limits

_hits = cache.hits


def limit(key: str, n: int, seconds: int):
    if not cache.allow(key, n, seconds):
        raise HTTPException(429, "too often")


def ip_of(req: Request) -> str:
    # nginx appends the real address last; anything before it could be made up by the client
    return (req.headers.get("x-forwarded-for") or (req.client.host if req.client else "?")).split(",")[-1].strip()


# ----------------------------------------------------------------- e-mail accounts

def hash_pw(pw: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    return salt + "$" + hashlib.scrypt(pw.encode(), salt=salt.encode(), n=2 ** 14, r=8, p=1).hex()


def check_pw(pw: str, stored: str | None) -> bool:
    if not stored or "$" not in stored:
        hash_pw(pw, "0" * 32)       # same work for unknown addresses
        return False
    return hmac.compare_digest(hash_pw(pw, stored.split("$")[0]), stored)


class Reg(BaseModel):
    email: str
    password: str
    name: str = ""
    lang: str = "ru"
    agree: bool = False


def clean_email(e: str) -> str:
    e = e.strip().lower()
    if len(e) > 160 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z0-9-]{2,}", e):
        raise HTTPException(400, "email")
    return e


@router.post("/api/auth/register")
def register(body: Reg, req: Request, db: Session = Depends(get_db)):
    limit("reg:" + ip_of(req), 8, 3600)
    e = clean_email(body.email)
    if not body.agree:
        raise HTTPException(400, "agree")
    if len(body.name.strip()) < 2:
        raise HTTPException(400, "name")
    if not 8 <= len(body.password) <= 200:
        raise HTTPException(400, "password")
    if db.scalar(select(User.id).where(User.email == e)):
        raise HTTPException(409, "exists")
    u = User(email=e, name=body.name.strip()[:120], pass_hash=hash_pw(body.password), lang=body.lang if body.lang in ("ru", "sr", "en") else "ru")
    db.add(u)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "exists")
    return {"token": _session_for(db, u), "user": me_dict(u)}


class Login(BaseModel):
    email: str
    password: str


@router.post("/api/auth/login")
def login(body: Login, req: Request, db: Session = Depends(get_db)):
    e = body.email.strip().lower()[:160]
    limit("login:" + ip_of(req), 20, 600)
    limit("login:" + e, 10, 600)
    u = db.scalar(select(User).where(User.email == e))
    if not check_pw(body.password[:200], u.pass_hash if u else None):
        raise HTTPException(401, "wrong")
    if u.banned:
        raise HTTPException(403, "banned")
    return {"token": _session_for(db, u), "user": me_dict(u)}


class Pw(BaseModel):
    old: str = ""
    new: str


@router.post("/api/auth/password")
def password(body: Pw, user: User = Depends(need_user), db: Session = Depends(get_db)):
    limit(f"pw:{user.id}", 10, 600)
    u = db.merge(user)
    if u.pass_hash and not check_pw(body.old, u.pass_hash):
        raise HTTPException(400, "wrong")
    if not u.email:
        raise HTTPException(400, "email")
    if not 8 <= len(body.new) <= 200:
        raise HTTPException(400, "password")
    u.pass_hash = hash_pw(body.new)
    db.execute(AuthSession.__table__.delete().where(AuthSession.user_id == u.id))
    db.commit()
    return {"token": _session_for(db, u)}


class Code(BaseModel):
    code: str


@router.post("/api/auth/admin")
def become_admin(body: Code, req: Request, user: User | None = Depends(current_user), db: Session = Depends(get_db)):
    """The owner proves himself with the code from the server's .env. A signed-in account becomes the admin;
    without one the code alone opens the owner's service account, so no registration is needed."""
    limit("adm:" + ip_of(req), 15, 3600)
    code = re.sub(r"^ADMIN_CODE\s*=", "", body.code.strip()).strip().strip("\"'")     # the whole line gets pasted too
    if len(ADMIN_CODE) < 12 or not hmac.compare_digest(code.encode(), ADMIN_CODE.encode()):
        raise HTTPException(403, "code")
    if user:
        if user.banned:
            raise HTTPException(403, "banned")
        u = db.merge(user)
        u.is_admin = True
        db.commit()
        return {"user": me_dict(u)}
    u = db.scalar(select(User).where(User.is_admin.is_(True), User.email.is_(None)).order_by(User.id))
    if not u:
        u = User(name="Администратор", is_admin=True, lang="ru")
        db.add(u)
        db.commit()
    return {"token": _session_for(db, u), "user": me_dict(u)}


class Prefs(BaseModel):
    prefs: dict


@router.post("/api/prefs")
def prefs(body: Prefs, user: User = Depends(need_user), db: Session = Depends(get_db)):
    u = db.merge(user)
    u.prefs = {k: bool(body.prefs.get(k, True)) for k in ("messages", "searches", "prices", "services")}
    db.commit()
    return {"prefs": u.prefs}


@router.delete("/api/account")
def account_delete(user: User = Depends(need_user), db: Session = Depends(get_db)):
    """Everything personal goes: account, chats, notices, favourites, own flats."""
    for x in db.scalars(select(Listing).where(Listing.owner_id == user.id)):
        x.status, x.active, x.contacts, x.owner_id, x.photos, x.description, x.address = "deleted", False, None, None, [], None, None
        x.source_name = None
    db.flush()
    db.delete(db.get(User, user.id))
    db.commit()
    return {"ok": True}


# ----------------------------------------------------------------- notices

def tell_admins(title: str, text: str, link: str):
    from .db import session_scope
    with session_scope() as s:
        for uid in s.scalars(select(User.id).where(User.is_admin.is_(True))):
            add_notice(s, uid, "news", title, text, link)


def add_notice(db: Session, uid: int, kind: str, title: str | tuple, text: str | tuple | None = None, link: str | None = None):
    """A tuple is a text with gaps: ("Новый отзыв: {} из 5", 4)."""
    lang = db.scalar(select(User.lang).where(User.id == uid))
    title, text = (say(lang, *v) if isinstance(v, tuple) else say(lang, v) if v else v for v in (title, text))
    # one unread notice per place: it is refreshed instead of piling up
    n = db.scalar(select(Notice).where(Notice.user_id == uid, Notice.kind == kind, Notice.link == link, Notice.read.is_(False))) if link else None
    if not n:
        n = Notice(user_id=uid, kind=kind, link=link)
        db.add(n)
    n.title, n.text, n.created_at = title[:200], (text or "")[:400] or None, now()
    from .more import push
    push(uid, title, text, link)


@router.get("/api/notices")
def notices(user: User = Depends(need_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Notice).where(Notice.user_id == user.id).order_by(desc(Notice.created_at)).limit(100)).all()
    out = [{"id": n.id, "kind": n.kind, "title": n.title, "text": n.text, "link": n.link, "read": n.read,
            "at": n.created_at.isoformat()} for n in rows]
    db.execute(update(Notice).where(Notice.user_id == user.id, Notice.read.is_(False)).values(read=True))
    db.commit()
    return {"items": out}


def unread_chats(db: Session, uid: int) -> int:
    return db.scalar(select(func.count(func.distinct(Message.chat_id))).join(Chat, Chat.id == Message.chat_id).where(
        Message.sender_id != uid,
        or_(and_(Chat.host_id == uid, Message.id > Chat.host_read), and_(Chat.guest_id == uid, Message.id > Chat.guest_read)))) or 0


@router.get("/api/badges")
def badges(user: User = Depends(need_user), db: Session = Depends(get_db)):
    return {"chats": unread_chats(db, user.id),
            "notices": db.scalar(select(func.count()).select_from(Notice).where(Notice.user_id == user.id, Notice.read.is_(False))) or 0}


def search_notices() -> dict:
    """From the collector: «3 new flats for your search» inside the app (Telegram gets its own messages)."""
    from .db import session_scope
    made = 0
    with session_scope() as s:
        for ss, u in s.execute(select(SavedSearch, User).join(User, User.id == SavedSearch.user_id).where(SavedSearch.active.is_(True))).all():
            if (u.prefs or {}).get("searches") is False:
                continue
            try:
                f = Filters(**ss.filters)
            except Exception:
                continue
            since = ss.seen_at or ss.created_at
            rows = s.execute(select(Listing.lat, Listing.lng, Listing.first_seen).where(
                *sql_conditions(f), Listing.first_seen > since, Listing.posted_at > now() - timedelta(days=3)).limit(500)).all()
            n = sum(1 for r in rows if polygon_ok(f, r.lat, r.lng))
            if n:
                link = f"/search?saved={ss.id}"
                add_notice(s, u.id, "search", "Новые квартиры по вашему поиску", f"{ss.name}: +{n}", link)
                ss.seen_at = max(r.first_seen for r in rows)
                made += 1
    return {"made": made}


# ----------------------------------------------------------------- chats

def person(u: User | None) -> dict:
    return {"id": u.id, "name": u.agency or u.name or "Пользователь", "avatar": u.avatar} if u else {"id": 0, "name": "Удалённый аккаунт", "avatar": None}


class ChatIn(BaseModel):
    topic: str
    id: int


def my_chat(cid: int, user: User, db: Session) -> Chat:
    c = db.get(Chat, cid)
    if not c or user.id not in (c.host_id, c.guest_id):
        raise HTTPException(404)
    return c


@router.post("/api/chats")
def chat_open(body: ChatIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    if body.topic == "listing":
        x = db.get(Listing, body.id)
        host = x.owner_id if x and x.source == "user" and x.status == "active" else None
        title = x.title if x else ""
    elif body.topic == "provider":
        p = db.get(Provider, body.id)
        host, title = (p.user_id, f"{CATEGORIES[p.category]}: {p.name}") if p and p.status == "active" and not p.claim else (None, "")
    elif body.topic == "request":
        r = db.get(ServiceRequest, body.id)
        host, title = (r.user_id, f"Заявка: {CATEGORIES[r.category].lower()}") if r and r.status == "open" else (None, "")
        if host and host != user.id and not db.scalar(select(Provider.id).where(Provider.user_id == user.id, Provider.status == "active")):
            raise HTTPException(403, "provider")
    else:
        raise HTTPException(400)
    if not host:
        raise HTTPException(404)
    if host == user.id:
        raise HTTPException(400, "self")
    q = select(Chat).where(Chat.topic == body.topic, Chat.topic_id == body.id, Chat.guest_id == user.id)
    c = db.scalar(q)
    if not c:
        limit(f"chat:{user.id}", 40, 86400)
        c = Chat(topic=body.topic, topic_id=body.id, title=(title or "Квартира")[:200], host_id=host, guest_id=user.id)
        db.add(c)
        try:
            db.commit()
        except IntegrityError:      # double tap
            db.rollback()
            c = db.scalar(q)
    return {"id": c.id}


@router.get("/api/chats")
def chats(user: User = Depends(need_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Chat).where(or_(Chat.host_id == user.id, Chat.guest_id == user.id), Chat.last_text.is_not(None))
                      .order_by(desc(Chat.last_at)).limit(200)).all()
    people = {u.id: u for u in db.scalars(select(User).where(User.id.in_({c.host_id for c in rows} | {c.guest_id for c in rows})))} if rows else {}
    pics = {x.id: (x.photos or [None])[0] for x in db.scalars(select(Listing).where(
        Listing.id.in_([c.topic_id for c in rows if c.topic == "listing"])))} if rows else {}
    unread = dict(db.execute(select(Message.chat_id, func.count()).join(Chat, Chat.id == Message.chat_id).where(
        Message.sender_id != user.id,
        or_(and_(Chat.host_id == user.id, Message.id > Chat.host_read), and_(Chat.guest_id == user.id, Message.id > Chat.guest_read)))
        .group_by(Message.chat_id)).all())
    return {"items": [{"id": c.id, "topic": c.topic, "title": c.title, "with": person(people.get(c.guest_id if c.host_id == user.id else c.host_id)),
                       "photo": pics.get(c.topic_id) if c.topic == "listing" else None, "text": c.last_text,
                       "at": c.last_at.isoformat(), "unread": unread.get(c.id, 0)} for c in rows]}


def msg_dict(m: Message, uid: int) -> dict:
    return {"id": m.id, "client_id": m.client_id, "mine": m.sender_id == uid, "text": m.text, "photo": m.photo, "reply_to": m.reply_to, "at": m.created_at.isoformat()}


@router.get("/api/chats/{cid}")
def chat_read(cid: int, after: int = 0, user: User = Depends(need_user), db: Session = Depends(get_db)):
    c = my_chat(cid, user, db)
    q = select(Message).where(Message.chat_id == cid, Message.id > after)
    rows = list(reversed(db.scalars(q.order_by(desc(Message.id)).limit(200)).all()))
    host = c.host_id == user.id
    if rows:
        top = rows[-1].id
        if host and top > c.host_read:
            c.host_read = top
        elif not host and top > c.guest_read:
            c.guest_read = top
        db.commit()
    out = {"messages": [msg_dict(m, user.id) for m in rows], "seen": c.guest_read if host else c.host_read, "blocked": c.blocked_by}
    if not after:
        x = db.get(Listing, c.topic_id) if c.topic == "listing" else None
        out.update({"title": c.title, "topic": c.topic, "topic_id": c.topic_id, "me": user.id,
                    "with": person(db.get(User, c.guest_id if host else c.host_id)), "listing": dict(card(x), active=x.active) if x else None})
    return out


class MsgIn(BaseModel):
    client_id: str
    text: str = ""
    photo: str | None = None
    reply_to: int | None = None


@router.post("/api/chats/{cid}")
def chat_send(cid: int, body: MsgIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    c = my_chat(cid, user, db)
    if c.blocked_by:
        raise HTTPException(403, "blocked")
    text = body.text.strip()[:3000]
    photo = body.photo if body.photo and re.fullmatch(r"/media/u/[0-9a-f]{24}\.webp", body.photo) else None
    if not text and not photo or not 6 <= len(body.client_id) <= 40:
        raise HTTPException(400, "empty")
    same = select(Message).where(Message.sender_id == user.id, Message.client_id == body.client_id)
    old = db.scalar(same)
    if old:
        return msg_dict(old, user.id)
    limit(f"msg:{user.id}", 40, 60)
    reply = body.reply_to if body.reply_to and db.scalar(select(Message.id).where(Message.id == body.reply_to, Message.chat_id == cid)) else None
    m = Message(chat_id=cid, reply_to=reply, sender_id=user.id, client_id=body.client_id, text=text or None, photo=photo)
    db.add(m)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return msg_dict(db.scalar(same), user.id)
    host = c.host_id == user.id
    other = db.get(User, c.guest_id if host else c.host_id)
    seen = c.guest_read if host else c.host_read
    first = not db.scalar(select(Message.id).where(Message.chat_id == cid, Message.sender_id == user.id, Message.id > seen, Message.id != m.id).limit(1))
    if host:
        c.host_read = m.id
    else:
        c.guest_read = m.id
    c.last_text, c.last_at = (text or "Фото")[:200], now()
    db.commit()
    # one ping per unread streak: to the phone and to Telegram
    if first and other and (other.prefs or {}).get("messages") is not False:
        from .more import push
        push(other.id, person(user)["name"], text or say(other.lang, "Фото"), f"/chats/{cid}")
    if first and other and other.tg_id and not other.bot_blocked and (other.prefs or {}).get("messages") is not False:
        tgapi.call("sendMessage", chat_id=other.tg_id, text=f"{say(other.lang, 'Новое сообщение от {}', person(user)['name'])}\n{c.title}\n\n{(text or say(other.lang, 'Фото'))[:200]}",
                   reply_markup={"inline_keyboard": [[{"text": say(other.lang, "Ответить"), "url": f"{SITE_URL}/chats/{cid}"}]]})
    return msg_dict(m, user.id)


@router.post("/api/chats/{cid}/block")
def chat_block(cid: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    c = my_chat(cid, user, db)
    if c.blocked_by and c.blocked_by != user.id:
        raise HTTPException(403)
    c.blocked_by = None if c.blocked_by else user.id
    db.commit()
    return {"blocked": c.blocked_by}


# ----------------------------------------------------------------- services

def provider_dict(p: Provider, u: User | None = None) -> dict:
    return {"id": p.id, "category": p.category, "name": p.name, "about": p.about, "area": p.area, "price": p.price,
            "phone": p.phone, "photo": p.photo, "status": p.status, "reason": p.reason, "user_id": p.user_id,
            "since": p.created_at.isoformat(), "unclaimed": bool(p.claim)}


def request_dict(r: ServiceRequest, u: User | None) -> dict:
    return {"id": r.id, "category": r.category, "text": r.text, "area": r.area, "when": r.when, "status": r.status,
            "by": person(u)["name"], "user_id": r.user_id, "at": r.created_at.isoformat()}


@router.get("/api/services")
def services(db: Session = Depends(get_db)):
    n = dict(db.execute(select(Provider.category, func.count()).where(Provider.status == "active").group_by(Provider.category)).all())
    return {"counts": n}


@router.get("/api/services/mine")
def services_mine(user: User = Depends(need_user), db: Session = Depends(get_db)):
    cards = db.scalars(select(Provider).where(Provider.user_id == user.id).order_by(Provider.id)).all()
    mine = db.scalars(select(ServiceRequest).where(ServiceRequest.user_id == user.id, ServiceRequest.status != "hidden").order_by(desc(ServiceRequest.id)).limit(50)).all()
    cats = [p.category for p in cards if p.status == "active"]
    inbox = db.execute(select(ServiceRequest, User).join(User, User.id == ServiceRequest.user_id).where(
        ServiceRequest.status == "open", ServiceRequest.category.in_(cats), ServiceRequest.user_id != user.id,
        ServiceRequest.created_at > now() - timedelta(days=21)).order_by(desc(ServiceRequest.id)).limit(60)).all() if cats else []
    return {"cards": [provider_dict(p) for p in cards], "requests": [request_dict(r, user) for r in mine],
            "inbox": [request_dict(r, u) for r, u in inbox]}


@router.get("/api/services/{cat}")
def services_cat(cat: str, db: Session = Depends(get_db)):
    if cat not in CATEGORIES:
        raise HTTPException(404)
    rows = db.scalars(select(Provider).where(Provider.category == cat, Provider.status == "active").order_by(desc(Provider.id)).limit(200)).all()
    from .more import ratings
    r = ratings(db, [p.id for p in rows])
    out = [{**provider_dict(p), "avg": r.get(p.id, (None, 0))[0], "reviews": r.get(p.id, (None, 0))[1]} for p in rows]
    # few reviews pull the score to 4: one five-star friend does not beat twenty happy clients
    out.sort(key=lambda p: -((p["avg"] or 4) * p["reviews"] + 4 * 3) / (p["reviews"] + 3))
    return {"items": out}


class ProviderIn(BaseModel):
    category: str
    name: str
    about: str
    area: str = ""
    price: str = ""
    phone: str = ""
    photo: str | None = None


@router.post("/api/services/provider")
def provider_save(body: ProviderIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    if body.category not in CATEGORIES or len(body.name.strip()) < 2 or len(body.about.strip()) < 20:
        raise HTTPException(400, "fields")
    p = db.scalar(select(Provider).where(Provider.user_id == user.id, Provider.category == body.category))
    if not p:
        p = Provider(user_id=user.id, category=body.category)
        db.add(p)
    p.name, p.about = body.name.strip()[:120], body.about.strip()[:1000]
    p.area, p.price = body.area.strip()[:120] or None, body.price.strip()[:80] or None
    p.phone = re.sub(r"[^\d+ ()-]", "", body.phone)[:32] or None
    p.photo = body.photo if body.photo and body.photo.startswith("/media/u/") else None
    p.status, p.reason = "pending", None
    db.commit()
    from .engage import notify_admins
    notify_admins(f"Новый мастер на проверке: {CATEGORIES[p.category]}\n{SITE_URL}/admin")
    return provider_dict(p)


@router.delete("/api/services/provider/{pid}")
def provider_delete(pid: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    p = db.get(Provider, pid)
    if not p or p.user_id != user.id:
        raise HTTPException(404)
    db.delete(p)
    db.commit()
    return {"ok": True}


class RequestIn(BaseModel):
    category: str
    text: str
    area: str = ""
    when: str = ""


@router.post("/api/services/request")
def request_create(body: RequestIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    if body.category not in CATEGORIES or len(body.text.strip()) < 10:
        raise HTTPException(400, "fields")
    limit(f"req:{user.id}", 6, 86400)
    r = ServiceRequest(user_id=user.id, category=body.category, text=body.text.strip()[:1500], area=body.area.strip()[:120] or None,
                       when=body.when.strip()[:40] or None)
    db.add(r)
    db.flush()
    n = 0
    for p in db.scalars(select(Provider).where(Provider.category == body.category, Provider.status == "active", Provider.claim.is_(None), Provider.user_id != user.id).limit(300)):
        u = db.get(User, p.user_id)
        if (u.prefs or {}).get("services") is not False:
            add_notice(db, p.user_id, "service", ("Новая заявка: {}", CATEGORIES[r.category]), r.text[:200], f"/services/mine?r={r.id}")
        n += 1
    db.commit()
    return {"id": r.id, "masters": n}


@router.post("/api/services/request/{rid}/close")
def request_close(rid: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    r = db.get(ServiceRequest, rid)
    if not r or r.user_id != user.id:
        raise HTTPException(404)
    r.status = "closed"
    db.commit()
    return {"ok": True}


# ----------------------------------------------------------------- articles

@router.get("/api/articles")
def articles(lang: str = "ru"):
    return {"items": [{k: say(lang, a[k]) for k in ("slug", "title", "lead", "icon")} for a in ARTICLES]}


@router.get("/api/articles/{slug}")
def article(slug: str, lang: str = "ru"):
    a = next((a for a in ARTICLES if a["slug"] == slug), None)
    if not a:
        raise HTTPException(404)
    return deep(lang, a)


# ----------------------------------------------------------------- admin panel

@router.get("/api/admin/panel")
def panel(admin: User = Depends(need_mod), db: Session = Depends(get_db)):
    day, week = now() - timedelta(days=1), now() - timedelta(days=7)

    def n(model, *w):
        return db.scalar(select(func.count()).select_from(model).where(*w)) or 0
    live = (Listing.active.is_(True), Listing.is_canonical.is_(True), Listing.hidden_reason.is_(None))
    oldest = db.scalar(select(func.min(Listing.first_seen)).where(Listing.source == "user", Listing.status == "pending"))
    return {
        "live": n(Listing, *live), "new_day": n(Listing, *live, Listing.first_seen > day), "own": n(Listing, *live, Listing.source == "user"),
        "users": n(User, User.ghost.is_not(True)), "users_week": n(User, User.created_at > week, User.ghost.is_not(True)), "messages_day": n(Message, Message.created_at > day),
        "favs": n(Favorite), "pending": n(Listing, Listing.source == "user", Listing.status == "pending"),
        "pending_oldest": oldest.isoformat() if oldest else None,
        "masters_pending": n(Provider, Provider.status == "pending"), "masters": n(Provider, Provider.status == "active"),
        "requests_open": n(ServiceRequest, ServiceRequest.status == "open"), "reports": n(Report, Report.status == "open"),
    }


@router.get("/api/admin/providers")
def admin_providers(status: str = "pending", admin: User = Depends(need_mod), db: Session = Depends(get_db)):
    rows = db.scalars(select(Provider).where(Provider.status == status).order_by(Provider.id).limit(200)).all()
    return {"items": [provider_dict(p) for p in rows]}


class Act(BaseModel):
    action: str
    reason: str | None = None


@router.post("/api/admin/providers/{pid}")
def admin_provider(pid: int, body: Act, admin: User = Depends(need_mod), db: Session = Depends(get_db)):
    p = db.get(Provider, pid)
    if not p:
        raise HTTPException(404)
    if body.action == "approve":
        p.status, p.reason = "active", None
        add_notice(db, p.user_id, "service", "Анкета мастера опубликована", CATEGORIES[p.category], "/services/mine")
    elif body.action in ("reject", "hide"):
        p.status, p.reason = "rejected", (body.reason or "Анкета не соответствует правилам")[:300]
        add_notice(db, p.user_id, "service", "Анкета мастера не прошла проверку", p.reason, "/services/mine")
    else:
        raise HTTPException(400)
    db.commit()
    return {"ok": True}


@router.get("/api/admin/requests")
def admin_requests(admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    rows = db.execute(select(ServiceRequest, User).join(User, User.id == ServiceRequest.user_id).order_by(desc(ServiceRequest.id)).limit(200)).all()
    return {"items": [request_dict(r, u) for r, u in rows]}


@router.post("/api/admin/requests/{rid}/hide")
def admin_request_hide(rid: int, admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    r = db.get(ServiceRequest, rid)
    if not r:
        raise HTTPException(404)
    r.status = "hidden"
    db.commit()
    return {"ok": True}


@router.get("/api/admin/users")
def admin_users(q: str = "", admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    s = select(User).where(User.ghost.is_not(True))
    if q.strip():
        like = "%" + re.sub(r"([%_\\])", r"\\\1", q.strip()) + "%"
        s = s.where(or_(User.name.ilike(like), User.email.ilike(like), User.username.ilike(like), User.phone.ilike(like)))
    rows = db.scalars(s.order_by(desc(User.id)).limit(100)).all()
    n = dict(db.execute(select(Listing.owner_id, func.count()).where(Listing.owner_id.in_([u.id for u in rows]), Listing.status == "active")
                        .group_by(Listing.owner_id)).all()) if rows else {}
    return {"items": [{"id": u.id, "name": u.name, "email": u.email, "username": u.username, "admin": is_admin(u), "banned": bool(u.banned),
                       "trusted": bool(u.trusted), "mod": bool(u.is_mod), "listings": n.get(u.id, 0), "since": u.created_at.isoformat()} for u in rows]}


@router.post("/api/admin/users/{uid}")
def admin_user(uid: int, body: Act, admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404)
    if body.action == "ban":
        if is_admin(u):
            raise HTTPException(400, "admin")
        u.banned = True
        for x in db.scalars(select(Listing).where(Listing.owner_id == uid, Listing.status.in_(("active", "pending")))):
            x.status, x.active, x.reject_reason = "rejected", False, "Аккаунт заблокирован"
        for p in db.scalars(select(Provider).where(Provider.user_id == uid)):
            p.status = "rejected"
        for r in db.scalars(select(ServiceRequest).where(ServiceRequest.user_id == uid, ServiceRequest.status == "open")):
            r.status = "hidden"
        db.execute(AuthSession.__table__.delete().where(AuthSession.user_id == uid))
    elif body.action == "unban":
        u.banned = False
    elif body.action in ("mod", "unmod"):
        u.is_mod = body.action == "mod"
    elif body.action in ("trust", "untrust"):
        u.trusted = body.action == "trust"
    else:
        raise HTTPException(400)
    db.commit()
    return {"ok": True}
