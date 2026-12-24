"""Kvart: connections (keys the owner enters in the admin), password recovery, linking Telegram, comparing flats,
masters added by the owner."""
from __future__ import annotations

import hashlib
import re
import secrets
import socket
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from . import ai, backup, mail, market, storage
from .api import _placed, _session_for, card, current_user, me_dict, need_admin, need_user
from .config import SITE_URL, bot_name, key, save_keys
from .db import get_db
from .kvart import CATEGORIES, clean_email, hash_pw, ip_of, limit, provider_dict
from .models import (AuthSession, Channel, Chat, Favorite, Listing, LoginCode, Provider, ResetLink, SavedSearch, ServiceRequest, User, now)
from .say import say

router = APIRouter()
_pool = ThreadPoolExecutor(2, thread_name_prefix="mail")


# ----------------------------------------------------------------- connections

# what the admin may set; secrets never travel back, only «is set» and the last characters
FIELDS = {"bot": ["BOT_TOKEN"], "ai": ["OPENROUTER_API_KEY"], "mail": ["MAIL_USER", "MAIL_PASS", "MAIL_HOST"],
          "s3": ["S3_ENDPOINT", "S3_BUCKET", "S3_REGION", "S3_KEY", "S3_SECRET"], "domain": ["DOMAIN"], "legal": ["LEGAL_NAME", "LEGAL_EMAIL"]}
SECRET = {"BOT_TOKEN", "OPENROUTER_API_KEY", "MAIL_PASS", "S3_SECRET"}


def _shown(n: str) -> dict:
    v = key(n)
    return {"set": bool(v), "value": ("…" + v[-4:] if v else "") if n in SECRET else v}


def _state(db: Session) -> dict:
    left = db.scalar(select(func.count()).select_from(Listing).where(*untranslated())) or 0
    return {"fields": {n: _shown(n) for l in FIELDS.values() for n in l}, "bot": bot_name(), "mail": mail.ready(), "mail_host": mail.host() if mail.ready() else "",
            "s3": storage.ready(), "ai": ai.enabled(), "untranslated": left, "backup": backup.status(), "site": SITE_URL}


def untranslated():
    L = Listing
    return [L.active.is_(True), L.is_canonical.is_(True), L.hidden_reason.is_(None), or_(L.lang.is_(None), L.lang != "ru"),
            func.length(func.coalesce(L.description, "")) > 20, ~func.coalesce(L.translations, func.jsonb_build_object()).has_key("ru")]     # noqa: W601


@router.get("/api/admin/connections")
def connections(admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    return _state(db)


class ConnIn(BaseModel):
    group: str
    values: dict[str, str]


def _bot_check(token: str) -> tuple[str, str | None]:
    if not re.fullmatch(r"\d{6,12}:[\w-]{30,}", token):
        return "", "Это не похоже на токен. Он выглядит так: 123456789:AA…"
    try:
        r = httpx.get(f"https://api.telegram.org/bot{token}/getMe", timeout=12).json()
    except Exception:
        return "", "Telegram сейчас не отвечает. Попробуйте через минуту"
    return (r["result"]["username"], None) if r.get("ok") else ("", "Telegram не узнал этот токен")


@router.post("/api/admin/connections")
def connect(body: ConnIn, admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    names = FIELDS.get(body.group)
    if not names or set(body.values) - set(names):
        raise HTTPException(400)
    old = {n: key(n) for n in names}
    new = {n: v.strip()[:300] for n, v in body.values.items()}
    err = None
    if body.group == "bot":
        name = ""
        if new.get("BOT_TOKEN"):
            name, err = _bot_check(new["BOT_TOKEN"])
        new["BOT_USERNAME"] = name
    elif body.group == "ai" and new.get("OPENROUTER_API_KEY"):
        try:
            r = httpx.get("https://openrouter.ai/api/v1/key", headers={"Authorization": "Bearer " + new["OPENROUTER_API_KEY"]}, timeout=12)
            err = None if r.status_code == 200 else "OpenRouter не принял этот ключ"
        except Exception:
            err = "OpenRouter сейчас не отвечает. Попробуйте через минуту"
    elif body.group == "domain" and new.get("DOMAIN"):
        d = re.sub(r"^https?://", "", new["DOMAIN"].lower()).split("/")[0]
        new["DOMAIN"] = d
        if not re.fullmatch(r"([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}", d):
            err = "Напишите только адрес, например kvart.rs"
        else:
            err = _dns(d)
    if err:
        raise HTTPException(400, "say:" + err)
    save_keys(new)
    if body.group == "mail" and mail.ready():
        err = mail.send(new.get("MAIL_USER") or key("MAIL_USER"), "Kvart: почта подключена", "Письма с сайта работают. Теперь люди смогут восстановить пароль.")
    elif body.group == "s3" and storage.ready():
        err = storage.check()
    if err:
        save_keys(old)
        raise HTTPException(400, "say:" + err)
    return _state(db)


def _dns(d: str) -> str | None:
    try:
        there = {x[4][0] for x in socket.getaddrinfo(d, 443, socket.AF_INET)}
    except OSError:
        there = set()
    try:
        here = {x[4][0] for x in socket.getaddrinfo(re.sub(r"^https?://", "", SITE_URL), 443, socket.AF_INET)}
    except OSError:
        return None
    return None if there & here else f"Домен пока не ведёт на сервер. Добавьте у регистратора запись A: {', '.join(sorted(here))}"


@router.post("/api/admin/backup")
def backup_now(admin: User = Depends(need_admin)):
    limit("backup", 3, 600)
    try:
        backup.run()
    except Exception as e:
        raise HTTPException(400, "say:" + str(e)[:200])
    return backup.status()


# ----------------------------------------------------------------- «Забыли пароль?»

class Mail(BaseModel):
    email: str
    lang: str = "ru"


@router.post("/api/auth/forgot")
def forgot(body: Mail, req: Request, db: Session = Depends(get_db)):
    """The answer is the same for a known and an unknown address."""
    if not mail.ready():
        raise HTTPException(503, "mail")
    e = clean_email(body.email)
    limit("forgot:" + ip_of(req), 10, 3600)
    limit("forgot:" + e, 3, 3600)
    u = db.scalar(select(User).where(User.email == e))
    if u and not u.banned:
        tok = secrets.token_urlsafe(32)
        db.execute(ResetLink.__table__.delete().where(or_(ResetLink.user_id == u.id, ResetLink.created_at < now() - timedelta(days=1))))
        db.add(ResetLink(hash=hashlib.sha256(tok.encode()).hexdigest(), user_id=u.id))
        db.commit()
        l = body.lang if body.lang in ("ru", "sr", "en") else "ru"
        # after «#» the code is not sent to any server, so it cannot stay in logs
        _pool.submit(mail.send, e, say(l, "Kvart: новый пароль"),
                     say(l, "Вы попросили новый пароль для Kvart. Нажмите кнопку и придумайте его. Ссылка работает один час и только один раз.")
                     + "\n\n" + say(l, "Если это были не вы, ничего не делайте: старый пароль продолжит работать."),
                     (say(l, "Придумать пароль"), f"{SITE_URL}/reset#{tok}"))
    return {"ok": True}


class NewPw(BaseModel):
    token: str
    password: str


@router.post("/api/auth/reset")
def reset(body: NewPw, req: Request, db: Session = Depends(get_db)):
    limit("reset:" + ip_of(req), 20, 3600)
    if not 8 <= len(body.password) <= 200:
        raise HTTPException(400, "password")
    r = db.get(ResetLink, hashlib.sha256(body.token.encode()).hexdigest(), with_for_update=True)
    if not r or r.created_at < now() - timedelta(hours=1):
        raise HTTPException(410, "link")
    u = db.get(User, r.user_id)
    if not u or u.banned:
        raise HTTPException(403, "banned")
    u.pass_hash = hash_pw(body.password)
    db.execute(ResetLink.__table__.delete().where(ResetLink.user_id == u.id))
    db.execute(AuthSession.__table__.delete().where(AuthSession.user_id == u.id))
    db.commit()
    return {"token": _session_for(db, u), "user": me_dict(u)}


# ----------------------------------------------------------------- Telegram for an account made with e-mail

@router.get("/api/me/telegram")
def link_telegram(code: str, user: User = Depends(need_user), db: Session = Depends(get_db)):
    """The person confirmed the code in the bot: his Telegram moves to the account he is signed in to."""
    lc = db.get(LoginCode, code)
    if not lc or lc.created_at < now() - timedelta(minutes=15):
        raise HTTPException(410, "expired")
    if not lc.user_id:
        return {"pending": True}
    t, u = db.get(User, lc.user_id), db.merge(user)
    db.delete(lc)
    if t.id != u.id:
        used = t.email or t.is_admin or t.is_mod or any(db.scalar(select(func.count()).select_from(m).where(c == t.id)) for m, c in (
            (Listing, Listing.owner_id), (Provider, Provider.user_id), (Favorite, Favorite.user_id), (SavedSearch, SavedSearch.user_id), (Channel, Channel.user_id),
            (ServiceRequest, ServiceRequest.user_id), (Chat, Chat.host_id), (Chat, Chat.guest_id)))
        if used:
            db.commit()
            raise HTTPException(409, "tg_used")
        tg, name = t.tg_id, t.username
        db.delete(t)
        db.flush()
        u.tg_id, u.username, u.bot_blocked = tg, name, False
    db.commit()
    return {"user": me_dict(u)}


# ----------------------------------------------------------------- comparing

class Ids(BaseModel):
    ids: list[int]


@router.post("/api/compare")
def compare(body: Ids, db: Session = Depends(get_db)):
    ids = list(dict.fromkeys(body.ids))[:3]
    rows = {x.id: x for x in db.scalars(select(Listing).where(Listing.id.in_(ids)))}
    out = []
    for i in ids:
        x = rows.get(i)
        if x and (x.source != "user" or x.status in ("active", "closed")):
            out.append({**card(x), "active": x.active, "elevator": x.elevator, "parking": x.parking, "terrace": x.terrace, "ac": x.ac, "heating": x.heating,
                        "deposit": x.deposit, "bench": market.bench(db, x), "placed": x.lat is not None and _placed(x.city, x)})
    return {"items": out}


# ----------------------------------------------------------------- masters added by the owner

class MasterIn(BaseModel):
    category: str
    name: str
    about: str
    area: str = ""
    price: str = ""
    phone: str


@router.post("/api/admin/masters")
def master_add(body: MasterIn, admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    """A card for a master who agreed by phone or in a chat. He takes it over with a personal link."""
    if body.category not in CATEGORIES or len(body.name.strip()) < 2 or len(body.about.strip()) < 20 or sum(c.isdigit() for c in body.phone) < 8:
        raise HTTPException(400, "fields")
    g = User(name=body.name.strip()[:120], ghost=True, lang="ru")
    db.add(g)
    db.flush()
    p = Provider(user_id=g.id, category=body.category, name=body.name.strip()[:120], about=body.about.strip()[:1000], area=body.area.strip()[:120] or None,
                 price=body.price.strip()[:80] or None, phone=re.sub(r"[^\d+ ()-]", "", body.phone)[:32], status="active", claim=secrets.token_urlsafe(16))
    db.add(p)
    db.commit()
    return {"link": f"{SITE_URL}/claim/{p.claim}"}


def _claimed(db: Session, code: str) -> Provider:
    p = db.scalar(select(Provider).where(Provider.claim == code)) if len(code) > 15 else None
    if not p:
        raise HTTPException(404)
    return p


@router.get("/api/claim/{code}")
def claim_see(code: str, db: Session = Depends(get_db)):
    return provider_dict(_claimed(db, code))


@router.post("/api/claim/{code}")
def claim_take(code: str, user: User = Depends(need_user), db: Session = Depends(get_db)):
    p = _claimed(db, code)
    if db.scalar(select(Provider.id).where(Provider.user_id == user.id, Provider.category == p.category)):
        raise HTTPException(409, "have_card")
    ghost = p.user_id
    p.user_id, p.claim = user.id, None
    db.flush()
    db.delete(db.get(User, ghost))
    db.commit()
    return {"category": p.category}


@router.delete("/api/claim/{code}")
def claim_refuse(code: str, db: Session = Depends(get_db)):
    """The master did not want the card: everything about him goes at once, no account needed."""
    db.delete(db.get(User, _claimed(db, code).user_id))
    db.commit()
    return {"ok": True}


@router.get("/api/legal")
def legal():
    return {"name": key("LEGAL_NAME"), "email": key("LEGAL_EMAIL")}
