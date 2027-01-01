"""Accounts & publishing: profile, apartments published on the site, photo upload, address search,
partner programme (links to us + auto-posting to the user's Telegram channel), agent pages,
shareable cards for socials, moderation.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
import secrets
import time
from datetime import timedelta
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse, Response
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import ai, pipeline, tgapi
from .api import MEDIA, card, current_user, is_admin, need_admin, need_mod, need_user
from .config import SITE_URL, bot_name
from .db import get_db
from .geo import BEOGRAD, NOVI_SAD, fold, haversine_m
from .say import say
from .models import Channel, Listing, PartnerLink, User, now

router = APIRouter()

FREE_LIMIT = 5           # active + pending apartments without partner status
LIFETIME_DAYS = 30
BUMP_EVERY_H = 24
UA = {"User-Agent": "Kvart/1.0 (apartment search for Serbia; https://github.com/Masonq/Kvadrat)"}
SITE_HOST = urlparse(SITE_URL).netloc.lower()
CENTER = {"beograd": (44.8125, 20.4612), "novi-sad": (45.2551, 19.8452)}
DISTRICTS = {"beograd": BEOGRAD, "novi-sad": NOVI_SAD}


# ----------------------------------------------------------------- helpers

def owner_public(u: User) -> dict:
    return {"id": u.id, "name": u.name, "agency": u.agency, "slug": u.slug, "partner": bool(u.partner),
            "avatar": u.avatar, "role": u.role, "username": u.username}


def profile_dict(u: User, db: Session) -> dict:
    active = db.scalar(select(func.count()).where(Listing.owner_id == u.id, Listing.status.in_(("active", "pending")))) or 0
    return {
        **owner_public(u), "lang": u.lang, "phone": u.phone, "contacts": u.contacts or {}, "bio": u.bio,
        "onboarded": bool(u.onboarded), "price_alerts": u.price_alerts is not False, "ref_code": ensure_ref(u, db), "bump_credits": u.bump_credits or 0,
        "limit": None if u.partner else FREE_LIMIT, "active_count": active,
        "ref_url": f"{SITE_URL}/?ref={u.ref_code}", "page_url": f"{SITE_URL}/a/{u.slug}" if u.slug else None,
    }


def ensure_ref(u: User, db: Session) -> str:
    if not u.ref_code:
        u.ref_code = secrets.token_urlsafe(6).replace("-", "x").replace("_", "y")[:8]
        db.commit()
    return u.ref_code


def slugify(s: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", fold(s or "")).strip("-")
    return s[:32] or "agent"


def unique_slug(db: Session, base: str, uid: int) -> str:
    s, n = slugify(base), 1
    while db.scalar(select(User.id).where(User.slug == s, User.id != uid)):
        n += 1
        s = f"{slugify(base)[:28]}-{n}"
    return s


def sync_owner(db: Session, u: User):
    """Owner info is denormalised into the user's listings (cards render without extra queries)."""
    pub = owner_public(u)
    for x in db.scalars(select(Listing).where(Listing.owner_id == u.id)):
        c = dict(x.contacts or {})
        c["owner"] = pub
        x.contacts = c
        x.advertiser = "agency" if u.role == "agent" else "owner"


@lru_cache(maxsize=1)
def _shapes():
    try:
        from shapely.geometry import shape
        from .boundaries import OUT
        data = json.loads(OUT.read_text())
        return {c: [(f["properties"]["name"], shape(f["geometry"])) for f in fc["features"]] for c, fc in data.items()}
    except Exception:
        return {}


def district_at(city: str, lat: float, lng: float) -> str | None:
    """District by the real outline (OSM); falls back to the nearest district centre."""
    try:
        from shapely.geometry import Point
        p = Point(lng, lat)
        for name, g in _shapes().get(city, []):
            if g.contains(p):
                return name
    except Exception:
        pass
    best = min(DISTRICTS[city].items(), key=lambda kv: haversine_m(lat, lng, kv[1][0], kv[1][1]), default=None)
    return best[0] if best and haversine_m(lat, lng, best[1][0], best[1][1]) < 15_000 else None


# ----------------------------------------------------------------- profile

class ProfilePatch(BaseModel):
    role: str | None = None
    name: str | None = None
    phone: str | None = None
    contacts: dict | None = None
    agency: str | None = None
    bio: str | None = None
    slug: str | None = None
    onboarded: bool | None = None
    ref: str | None = None
    avatar: str | None = None
    price_alerts: bool | None = None


@router.get("/api/profile")
def profile(user: User = Depends(need_user), db: Session = Depends(get_db)):
    return profile_dict(db.merge(user), db)


@router.post("/api/profile")
def profile_patch(body: ProfilePatch, user: User = Depends(need_user), db: Session = Depends(get_db)):
    u = db.merge(user)
    if body.role in ("seeker", "owner", "agent"):
        u.role = body.role
    if body.name is not None and body.name.strip():
        u.name = body.name.strip()[:120]
    if body.phone is not None:
        u.phone = re.sub(r"[^\d+ ]", "", body.phone)[:32] or None
    if body.contacts is not None:
        c = {k: str(v).strip()[:80] for k, v in body.contacts.items() if k in ("telegram", "whatsapp", "viber", "phone") and v}
        if "telegram" in c:
            c["telegram"] = c["telegram"].lstrip("@").split("/")[-1]
        u.contacts = c
    if body.agency is not None:
        u.agency = body.agency.strip()[:120] or None
    if body.bio is not None:
        u.bio = body.bio.strip()[:1000] or None
    if body.avatar is not None and (body.avatar.startswith("/media/") or not body.avatar):
        u.avatar = body.avatar or None
    if body.onboarded:
        u.onboarded = True
    if body.price_alerts is not None:
        u.price_alerts = body.price_alerts
    if body.ref and not u.referred_by:
        r = db.scalar(select(User).where(User.ref_code == body.ref))
        if r and r.id != u.id:
            u.referred_by = r.id
    if u.role in ("owner", "agent") and (body.slug or not u.slug):
        u.slug = unique_slug(db, body.slug or u.agency or u.name or f"user{u.id}", u.id)
    sync_owner(db, u)
    db.commit()
    return profile_dict(u, db)


# ----------------------------------------------------------------- uploads & address

@router.post("/api/upload")
async def upload(file: UploadFile = File(...), user: User = Depends(need_user)):
    raw = await file.read()
    if len(raw) > 20 * 1024 * 1024:
        raise HTTPException(413, "too big")
    try:
        try:
            import pillow_heif  # iPhone HEIC
            pillow_heif.register_heif_opener()
        except Exception:
            pass
        im = Image.open(io.BytesIO(raw))
        im = ImageOps.exif_transpose(im).convert("RGB")
    except Exception:
        raise HTTPException(400, "not an image")
    if min(im.size) < 300:
        raise HTTPException(400, "too small")
    im.thumbnail((2000, 2000))
    name = hashlib.sha1(raw).hexdigest()[:24] + ".webp"
    d = MEDIA / "u"
    d.mkdir(parents=True, exist_ok=True)
    im.save(d / name, "WEBP", quality=84, method=5)
    return {"url": f"/media/u/{name}", "w": im.width, "h": im.height}


_geo_cache: dict[str, tuple[float, list]] = {}


@router.get("/api/geo/search")
def geo_search(q: str, city: str = "beograd"):
    q = q.strip()[:120]
    if len(q) < 3:
        return {"items": []}
    key = f"{city}|{fold(q)}"
    hit = _geo_cache.get(key)
    if hit and time.time() - hit[0] < 86400:
        return {"items": hit[1]}
    lat, lng = CENTER.get(city, CENTER["beograd"])
    items: list[dict] = []
    # the urban core first (same street names repeat in Obrenovac, Mladenovac, Petrovaradin…), then the wider city
    for dx, dy in ((.14, .10), (.35, .25)):
        r = httpx.get("https://nominatim.openstreetmap.org/search", headers=UA, timeout=10, params={
            "q": f"{q}, {'Beograd' if city == 'beograd' else 'Novi Sad'}", "format": "jsonv2", "limit": 10,
            "countrycodes": "rs", "addressdetails": 1, "accept-language": "sr-Latn",
            "viewbox": f"{lng - dx},{lat + dy},{lng + dx},{lat - dy}", "bounded": 1})
        if r.status_code != 200:
            break
        seen = set()
        for it in r.json():
            a = it.get("address") or {}
            street = " ".join(filter(None, [a.get("road") or a.get("pedestrian") or it.get("name"), a.get("house_number")]))
            town = a.get("town") or a.get("village") or ""
            sub = ", ".join(filter(None, [a.get("suburb") or a.get("city_district") or a.get("neighbourhood"), town]))
            la, lo = float(it["lat"]), float(it["lon"])
            label = street or it.get("display_name", "").split(",")[0]
            if (label, sub) in seen:
                continue
            seen.add((label, sub))
            items.append({"label": label, "sub": sub, "lat": la, "lng": lo, "exact": bool(a.get("house_number")),
                          "_d": (la - lat) ** 2 + ((lo - lng) * 0.71) ** 2})
        if items:
            break
    items.sort(key=lambda x: x["_d"])
    for it in items:
        it.pop("_d", None)
    items = items[:6]
    _geo_cache[key] = (time.time(), items)
    return {"items": items}


@router.get("/api/geo/district")
def geo_district(city: str, lat: float, lng: float):
    return {"district": district_at(city, lat, lng)}


class Describe(BaseModel):
    text: str = ""
    facts: dict = {}
    lang: str = "sr"


@router.post("/api/ai/describe")
def ai_describe(body: Describe, user: User = Depends(need_user)):
    if not ai.enabled():
        raise HTTPException(503, "ai off")
    lang = {"sr": "Serbian (Latin script)", "ru": "Russian", "en": "English"}.get(body.lang, "Serbian (Latin script)")
    out = ai._chat([
        {"role": "system", "content": (
            "You write apartment listings for a real-estate site in Serbia. Rewrite the owner's notes into a clear, "
            f"friendly description in {lang}: 3 short paragraphs (what it is and where; inside and condition; terms). "
            "Use only facts given, never invent. No emojis, no hashtags, no CAPS, no phone numbers or links. Max 900 characters.")},
        {"role": "user", "content": json.dumps({"notes": body.text[:2000], "facts": body.facts}, ensure_ascii=False)},
    ], max_tokens=700)
    if not out:
        raise HTTPException(502, "ai failed")
    return {"text": out.strip()}


# ----------------------------------------------------------------- my apartments

class MyListing(BaseModel):
    id: int | None = None
    deal: str
    city: str
    address: str | None = None
    lat: float
    lng: float
    exact: bool = True
    price: float
    m2: float | None = None
    rooms: float | None = None
    floor: int | None = None
    total_floors: int | None = None
    furnished: str | None = None
    pets: bool | None = None
    elevator: bool | None = None
    parking: bool | None = None
    terrace: bool | None = None
    ac: bool | None = None
    heating: str | None = None
    deposit: float | None = None
    description: str = ""
    photos: list[str] = []
    contacts: dict = {}


ROOM_SR = {0.5: "Студия", 1.0: "1-комнатная", 1.5: "1,5-комнатная", 2.0: "2-комнатная",
           2.5: "2,5-комнатная", 3.0: "3-комнатная", 3.5: "3,5-комнатная", 4.0: "4-комнатная"}


def my_dict(x: Listing) -> dict:
    d = card(x)
    d.update({"status": x.status, "views": x.views or 0, "contact_clicks": x.contact_clicks or 0,
              "expires_at": x.expires_at.isoformat() if x.expires_at else None,
              "bumped_at": x.bumped_at.isoformat() if x.bumped_at else None, "reject_reason": x.reject_reason,
              "photos": x.photos or [], "description": x.description, "contacts": {k: v for k, v in (x.contacts or {}).items() if k != "owner"},
              "favs": 0, "elevator": x.elevator, "parking": x.parking, "terrace": x.terrace, "ac": x.ac,
              "heating": x.heating, "deposit": x.deposit})
    return d


def _quota_ok(db: Session, u: User, exclude: int | None = None) -> bool:
    if u.partner:
        return True
    q = select(func.count()).where(Listing.owner_id == u.id, Listing.status.in_(("active", "pending")))
    if exclude:
        q = q.where(Listing.id != exclude)
    return (db.scalar(q) or 0) < FREE_LIMIT


@router.get("/api/my/listings")
def my_listings(user: User = Depends(need_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Listing).where(Listing.owner_id == user.id, Listing.status != "deleted")
                      .order_by(Listing.first_seen.desc())).all()
    from .models import Favorite
    favs = dict(db.execute(select(Favorite.listing_id, func.count()).where(Favorite.listing_id.in_([x.id for x in rows]))
                           .group_by(Favorite.listing_id)).all()) if rows else {}
    out = []
    for x in rows:
        d = my_dict(x)
        d["favs"] = favs.get(x.id, 0)
        out.append(d)
    return {"items": out}


OWN_PHOTO = re.compile(r"/media/u/[0-9a-f]{24}\.webp")


class PhotosIn(BaseModel):
    photos: list[str] = []


@router.post("/api/my/photos")
def my_photos(body: PhotosIn, user: User = Depends(need_user)):
    """A draft lives only in the browser: which of its photos are already cleaned away. The rest get a fresh date, so the cleaning waits for the draft."""
    gone = []
    for p in body.photos[:20]:
        try:
            if not OWN_PHOTO.fullmatch(p):
                raise OSError
            os.utime(MEDIA / p.removeprefix("/media/"))
        except OSError:
            gone.append(p)
    return {"gone": gone}


@router.post("/api/my/listings")
def my_save(body: MyListing, user: User = Depends(need_user), db: Session = Depends(get_db)):
    u = db.merge(user)
    if u.banned:
        raise HTTPException(403, "banned")
    if body.deal not in ("rent", "daily", "sale") or body.city not in ("beograd", "novi-sad"):
        raise HTTPException(400, "deal/city")
    lo, hi = pipeline.PRICE_RANGE[body.deal] if hasattr(pipeline, "PRICE_RANGE") else (1, 1e9)
    if not (lo <= body.price <= hi):
        raise HTTPException(400, "price")
    if body.m2 is None or not 10 < body.m2 <= 2000:
        raise HTTPException(400, "m2")
    if len(body.description.strip()) < 50:
        raise HTTPException(400, "description")
    photos = [p for p in body.photos if OWN_PHOTO.fullmatch(p)][:20]
    if len(photos) < 3:
        raise HTTPException(400, "photos")
    if not all((MEDIA / p.removeprefix("/media/")).is_file() for p in photos):
        raise HTTPException(409, "photos gone")
    if haversine_m(body.lat, body.lng, *CENTER[body.city]) > 40_000:
        raise HTTPException(400, "location")
    contacts = {k: str(v).strip()[:80] for k, v in (body.contacts or {}).items() if k in ("telegram", "whatsapp", "viber", "phone") and v}
    if not contacts:
        raise HTTPException(400, "contacts")
    if body.id:
        x = db.get(Listing, body.id)
        if not x or x.owner_id != u.id:
            raise HTTPException(404)
    else:
        if not _quota_ok(db, u):
            raise HTTPException(402, "limit")
        x = Listing(source="user", source_id=secrets.token_hex(8), url="", owner_id=u.id, first_seen=now(),
                    posted_at=now(), views=0, contact_clicks=0, detail_done=True, dedup_done=False)
        db.add(x)
    district = district_at(body.city, body.lat, body.lng)
    x.deal, x.city, x.district, x.address = body.deal, body.city, district, (body.address or "")[:200] or None
    x.lat, x.lng, x.geo_exact, x.geo_tried = body.lat, body.lng, bool(body.exact), True
    x.price, x.m2, x.rooms, x.floor, x.total_floors = body.price, body.m2, body.rooms, body.floor, body.total_floors
    x.furnished, x.pets, x.elevator, x.parking, x.terrace, x.ac = body.furnished, body.pets, body.elevator, body.parking, body.terrace, body.ac
    x.heating, x.deposit = (body.heating or None), body.deposit
    x.description = body.description.strip()[:5000] or None
    x.photos, x.phash = photos, None
    x.advertiser = "agency" if u.role == "agent" else "owner"
    x.source_name = u.agency or u.name or "Kvart"
    x.title = ", ".join(filter(None, [ROOM_SR.get(x.rooms or 0, "Квартира"), f"{int(x.m2)} м²" if x.m2 else None, district]))
    x.lang = "ru" if re.search(r"[а-яА-Я]{4}", x.description or "") else "sr"
    x.contacts = {**contacts, "owner": owner_public(u)}
    x.expires_at = now() + timedelta(days=LIFETIME_DAYS)
    db.flush()
    x.url = f"{SITE_URL}/l/{x.id}"
    pipeline.set_search_text(x)
    pipeline._price_m2(x) if hasattr(pipeline, "_price_m2") else None
    # moderation: trusted / partners go live at once, newcomers wait for a quick check
    go_live = bool(u.trusted)
    x.status = "active" if go_live else "pending"
    x.active = go_live
    x.hidden_reason = None if go_live else "moderation"
    x.is_canonical = True
    x.reject_reason = None
    x.updated_at = now()
    from .review import find_dups
    find_dups(db, x)
    db.commit()
    if go_live:
        publish_effects(db, x, u)
    else:
        from .engage import ping_pending
        ping_pending(x, u)
    return my_dict(x)


@router.post("/api/my/listings/{lid}/{action}")
def my_action(lid: int, action: str, user: User = Depends(need_user), db: Session = Depends(get_db)):
    u = db.merge(user)
    x = db.get(Listing, lid)
    if not x or x.owner_id != u.id:
        raise HTTPException(404)
    if action == "bump":
        if x.status != "active":
            raise HTTPException(400, "not active")
        free = not x.bumped_at or x.bumped_at < now() - timedelta(hours=BUMP_EVERY_H)
        if not free:
            if (u.bump_credits or 0) <= 0:
                raise HTTPException(429, "wait")
            u.bump_credits -= 1
        x.bumped_at = x.posted_at = now()
    elif action == "close":
        x.status, x.active = "closed", False
    elif action == "renew":
        if x.status in ("closed",) and not _quota_ok(db, u, exclude=x.id):
            raise HTTPException(402, "limit")
        if x.status == "closed":
            x.status = "active" if (u.trusted or u.partner) else "pending"
            x.active = x.status == "active"
            x.hidden_reason = None if x.active else "moderation"
            if not x.active:
                from .engage import ping_pending
                db.commit()
                ping_pending(x, u)
        x.expires_at = now() + timedelta(days=LIFETIME_DAYS)
    elif action == "delete":
        x.status, x.active = "deleted", False
    else:
        raise HTTPException(400)
    db.commit()
    return my_dict(x)


def publish_effects(db: Session, x: Listing, u: User):
    """Things that happen when an apartment goes live: autopost to the owner's channels, referral reward."""
    for ch in db.scalars(select(Channel).where(Channel.user_id == u.id, Channel.active.is_(True))):
        post_to_channel(ch, x, u)
    if u.referred_by:
        first = db.scalar(select(func.count()).where(Listing.owner_id == u.id, Listing.status.in_(("active", "closed")))) == 1
        r = db.get(User, u.referred_by)
        if first and r:
            r.bump_credits = (r.bump_credits or 0) + 3
            u.bump_credits = (u.bump_credits or 0) + 1
    db.commit()


# ----------------------------------------------------------------- public: contacts, agent page

@router.post("/api/listings/{lid}/contact")
def contact_click(lid: int, db: Session = Depends(get_db)):
    x = db.get(Listing, lid)
    if x and x.source == "user":
        x.contact_clicks = (x.contact_clicks or 0) + 1
        from .engage import bump_day
        bump_day(db, lid, "contacts")
        db.commit()
    return {"ok": True}


@router.get("/api/agents/{slug}")
def agent(slug: str, db: Session = Depends(get_db)):
    u = db.scalar(select(User).where(User.slug == slug))
    if not u or u.banned:
        raise HTTPException(404)
    rows = db.scalars(select(Listing).where(Listing.owner_id == u.id, Listing.status == "active")
                      .order_by(Listing.posted_at.desc())).all()
    return {"agent": {**owner_public(u), "bio": u.bio, "contacts": u.contacts or {}, "since": u.created_at.isoformat(),
                      "count": len(rows)}, "items": [card(x) for x in rows]}


# ----------------------------------------------------------------- partner programme

def check_link(pl: PartnerLink) -> str:
    """ok | missing | review — is there a link to us on the user's channel/site?"""
    host = SITE_HOST.split(":")[0]
    needles = {host, host.replace("www.", "")} | ({f"t.me/{bot_name().lower()}"} if bot_name() else set())
    try:
        if pl.kind == "instagram":
            return "review"
        url = pl.url
        if pl.kind == "telegram":
            handle = url.split("t.me/")[-1].lstrip("@").split("/")[0].split("?")[0]
            url = f"https://t.me/{handle}"
        elif not url.startswith("http"):
            url = "https://" + url
        r = httpx.get(url, headers=UA, timeout=15, follow_redirects=True)
        html = r.text.lower()
        return "ok" if any(n and n.lower() in html for n in needles) else "missing"
    except Exception:
        return "missing"


def refresh_partner(db: Session, u: User):
    ok_link = db.scalar(select(func.count()).where(PartnerLink.user_id == u.id, PartnerLink.status == "ok")) or 0
    ch = db.scalar(select(func.count()).where(Channel.user_id == u.id, Channel.active.is_(True))) or 0
    u.partner = bool(ok_link or ch)


class LinkIn(BaseModel):
    kind: str
    url: str


@router.get("/api/partner")
def partner(user: User = Depends(need_user), db: Session = Depends(get_db)):
    u = db.merge(user)
    links = db.scalars(select(PartnerLink).where(PartnerLink.user_id == u.id).order_by(PartnerLink.id)).all()
    chans = db.scalars(select(Channel).where(Channel.user_id == u.id).order_by(Channel.id)).all()
    invited = db.scalar(select(func.count()).where(User.referred_by == u.id)) or 0
    return {
        "partner": bool(u.partner), "bot": bot_name(), "site": SITE_URL, "host": SITE_HOST,
        "links": [{"id": l.id, "kind": l.kind, "url": l.url, "status": l.status,
                   "checked_at": l.checked_at.isoformat() if l.checked_at else None} for l in links],
        "channels": [{"id": c.id, "title": c.title, "username": c.username, "active": c.active, "posts": c.posts or 0} for c in chans],
        "invited": invited, "ref_url": f"{SITE_URL}/?ref={ensure_ref(u, db)}",
        "page_url": f"{SITE_URL}/a/{u.slug}" if u.slug else None,
    }


@router.post("/api/partner/links")
def partner_add(body: LinkIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    u = db.merge(user)
    if body.kind not in ("telegram", "site", "instagram") or len(body.url.strip()) < 4:
        raise HTTPException(400)
    pl = PartnerLink(user_id=u.id, kind=body.kind, url=body.url.strip()[:300])
    db.add(pl)
    db.flush()
    pl.status, pl.checked_at = check_link(pl), now()
    refresh_partner(db, u)
    db.commit()
    return partner(user, db)


@router.post("/api/partner/links/{pid}/check")
def partner_recheck(pid: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    pl = db.get(PartnerLink, pid)
    if not pl or pl.user_id != user.id:
        raise HTTPException(404)
    if pl.status != "review":
        pl.status, pl.checked_at = check_link(pl), now()
    refresh_partner(db, db.merge(user))
    db.commit()
    return partner(user, db)


@router.delete("/api/partner/links/{pid}")
def partner_del(pid: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    pl = db.get(PartnerLink, pid)
    if pl and pl.user_id == user.id:
        db.delete(pl)
        refresh_partner(db, db.merge(user))
        db.commit()
    return partner(user, db)


class ChannelIn(BaseModel):
    handle: str


@router.post("/api/partner/channel")
def channel_add(body: ChannelIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    """The user added our bot as an admin of their channel; we verify the bot can post and the user is an admin there."""
    u = db.merge(user)
    h = body.handle.strip().split("t.me/")[-1].lstrip("@").split("/")[0]
    chat = (tgapi.call("getChat", chat_id=f"@{h}") or {}).get("result")
    if not chat:
        raise HTTPException(404, "channel")
    me = (tgapi.call("getMe") or {}).get("result") or {}
    bot_m = ((tgapi.call("getChatMember", chat_id=chat["id"], user_id=me.get("id")) or {}).get("result")) or {}
    if bot_m.get("status") != "administrator" or bot_m.get("can_post_messages") is False:
        raise HTTPException(409, "bot_not_admin")
    usr_m = ((tgapi.call("getChatMember", chat_id=chat["id"], user_id=u.tg_id) or {}).get("result")) or {}
    if usr_m.get("status") not in ("creator", "administrator"):
        raise HTTPException(403, "not_your_channel")
    ch = db.scalar(select(Channel).where(Channel.chat_id == chat["id"]))
    if ch and ch.user_id != u.id:
        raise HTTPException(409, "taken")
    if not ch:
        ch = Channel(user_id=u.id, chat_id=chat["id"])
        db.add(ch)
    ch.title, ch.username, ch.active = chat.get("title"), chat.get("username"), True
    refresh_partner(db, u)
    db.commit()
    return partner(user, db)


@router.delete("/api/partner/channel/{cid}")
def channel_del(cid: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    ch = db.get(Channel, cid)
    if ch and ch.user_id == user.id:
        db.delete(ch)
        refresh_partner(db, db.merge(user))
        db.commit()
    return partner(user, db)


PER = {"rent": "/mes", "daily": "/noć", "sale": ""}


def post_text(x: Listing) -> str:
    price = f"€ {int(x.price):,}".replace(",", ".") + PER.get(x.deal, "")
    facts = " · ".join(filter(None, [ROOM_SR.get(x.rooms or 0), f"{int(x.m2)} m²" if x.m2 else None,
                                     f"{x.floor}/{x.total_floors} sprat" if x.floor is not None and x.total_floors else None]))
    desc = (x.description or "").strip()
    if len(desc) > 600:
        desc = desc[:600].rsplit(" ", 1)[0] + "…"
    head = {"rent": "Izdavanje", "daily": "Na dan", "sale": "Prodaja"}[x.deal]
    return f"<b>{head} · {price}</b>\n📍 {x.district or ''}{', ' + x.address if x.address else ''}\n{facts}\n\n{desc}".strip()


def post_to_channel(ch: Channel, x: Listing, u: User):
    photo = (x.photos or [None])[0]
    if not photo:
        return
    url = f"{SITE_URL}/l/{x.id}?src=tg"
    kb = {"inline_keyboard": [[{"text": "Detaljnije i kontakt", "url": url}],
                              [{"text": "Svi stanovi", "url": f"{SITE_URL}/a/{u.slug}?src=tg" if u.slug else SITE_URL}]]}
    r = tgapi.call("sendPhoto", chat_id=ch.chat_id, photo=SITE_URL + photo if photo.startswith("/") else photo,
                   caption=post_text(x)[:1000], parse_mode="HTML", reply_markup=kb)
    if r and r.get("ok"):
        ch.posts = (ch.posts or 0) + 1
    elif r and r.get("error_code") in (400, 403):
        ch.active = False


def recheck_partners(limit: int = 50) -> dict:
    """Daily: links still in place? (called from the crawler tick)"""
    from .db import session_scope
    done = lost = 0
    with session_scope() as s:
        rows = s.scalars(select(PartnerLink).where(PartnerLink.kind != "instagram",
                                                   (PartnerLink.checked_at.is_(None)) | (PartnerLink.checked_at < now() - timedelta(hours=24)))
                         .limit(limit)).all()
        for pl in rows:
            st = check_link(pl)
            lost += int(pl.status == "ok" and st != "ok")
            pl.status, pl.checked_at = st, now()
            done += 1
        for uid in {pl.user_id for pl in rows}:
            u = s.get(User, uid)
            if u:
                refresh_partner(s, u)
        # expire old apartments
        for x in s.scalars(select(Listing).where(Listing.source == "user", Listing.status == "active", Listing.expires_at < now())):
            x.status, x.active = "closed", False
    return {"checked": done, "lost": lost}


# ----------------------------------------------------------------- moderation (admin)

@router.get("/api/admin/moderation")
def moderation(admin: User = Depends(need_mod), db: Session = Depends(get_db)):
    rows = db.scalars(select(Listing).where(Listing.source == "user", Listing.status == "pending").order_by(Listing.first_seen)).all()
    links = db.scalars(select(PartnerLink).where(PartnerLink.status == "review")).all()
    return {"items": [my_dict(x) for x in rows],
            "links": [{"id": l.id, "user_id": l.user_id, "kind": l.kind, "url": l.url} for l in links]}


class ModIn(BaseModel):
    action: str
    reason: str | None = None


def moderate_listing(db: Session, x: Listing, action: str, reason: str | None = None) -> bool:
    """approve | reject | ban — used by /admin and by the bot buttons."""
    if x.status != "pending" and action != "ban":
        return False
    u = db.get(User, x.owner_id)
    if action == "approve":
        x.status, x.active, x.hidden_reason, x.posted_at = "active", True, None, now()
        db.commit()
        publish_effects(db, x, u)
        notify_owner(u, x, True)
    elif action == "reject":
        x.status, x.active, x.reject_reason = "rejected", False, (reason or "Объявление не соответствует правилам размещения")[:300]
        db.commit()
        notify_owner(u, x, False)
    elif action == "ban":
        x.status, x.active = "rejected", False
        u.banned = True
        db.commit()
    return True


@router.post("/api/admin/moderation/{lid}")
def moderate(lid: int, body: ModIn, admin: User = Depends(need_mod), db: Session = Depends(get_db)):
    x = db.get(Listing, lid)
    if not x or x.source != "user":
        raise HTTPException(404)
    if body.action == "ban" and not is_admin(admin):
        raise HTTPException(403, "admin")
    if body.action == "reject" and not (body.reason or "").strip():
        raise HTTPException(400, "reason")
    moderate_listing(db, x, body.action, body.reason)
    return {"ok": True}


@router.post("/api/admin/links/{pid}")
def moderate_link(pid: int, body: ModIn, admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    pl = db.get(PartnerLink, pid)
    if not pl:
        raise HTTPException(404)
    pl.status, pl.checked_at = ("ok" if body.action == "approve" else "missing"), now()
    refresh_partner(db, db.get(User, pl.user_id))
    db.commit()
    return {"ok": True}


def notify_owner(u: User, x: Listing, ok: bool):
    if not u:
        return
    from .db import session_scope
    from .kvart import add_notice
    with session_scope() as s:
        add_notice(s, u.id, "listing", "Объявление опубликовано" if ok else "Объявление не прошло проверку",
                   x.title if ok else (x.reject_reason or x.title), f"/l/{x.id}" if ok else f"/post/{x.id}")
    if not u.tg_id:
        return
    url = f"{SITE_URL}/l/{x.id}" if ok else f"{SITE_URL}/my"
    text = (f"✅ {say(u.lang, 'Объявление опубликовано')}: {x.title}" if ok else f"{say(u.lang, 'Объявление не прошло проверку')}: {x.title}\n{x.reject_reason or ''}").strip()
    tgapi.call("sendMessage", chat_id=u.tg_id, text=text, reply_markup={"inline_keyboard": [[{"text": say(u.lang, "Открыть"), "url": url}]]})


# ----------------------------------------------------------------- share cards (stories / posts)

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"


@lru_cache(maxsize=32)
def _font(name: str, size: int, weight: int) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(FONT_DIR / f"onest-{name}.ttf"), size)
    try:
        f.set_variation_by_axes([weight])
    except Exception:
        pass
    return f


@lru_cache(maxsize=1)
def _cmaps():
    from fontTools.ttLib import TTFont
    return {n: set(TTFont(str(FONT_DIR / f"onest-{n}.ttf")).getBestCmap()) for n in ("latin", "latin-ext", "cyrillic")}


def _runs(text: str):
    cm = _cmaps()
    cur, buf = None, ""
    for ch in text:
        n = next((k for k in ("latin", "latin-ext", "cyrillic") if ord(ch) in cm[k]), "latin")
        if ch == " " and cur:
            n = cur
        if n != cur and buf:
            yield cur, buf
            buf = ""
        cur, buf = n, buf + ch
    if buf:
        yield cur, buf


def text_w(text: str, size: int, weight: int) -> int:
    return int(sum(_font(n, size, weight).getlength(t) for n, t in _runs(text)))


def draw_text(d: ImageDraw.ImageDraw, xy, text: str, size: int, weight: int = 500, fill=(64, 40, 26)):
    x, y = xy
    for n, t in _runs(text):
        f = _font(n, size, weight)
        d.text((x, y), t, font=f, fill=fill)
        x += f.getlength(t)


def _fetch_img(src: str) -> Image.Image | None:
    try:
        if src.startswith("/media/"):
            return Image.open(MEDIA / src[len("/media/"):]).convert("RGB")
        r = httpx.get(src, headers=UA, timeout=15, follow_redirects=True)
        return Image.open(io.BytesIO(r.content)).convert("RGB")
    except Exception:
        return None


ROOMS_LBL = {"sr": ROOM_SR, "ru": {0.5: "Студия", 1.0: "1-комнатная", 1.5: "1.5-комнатная", 2.0: "2-комнатная", 2.5: "2.5-комнатная",
                                    3.0: "3-комнатная", 3.5: "3.5-комнатная", 4.0: "4+ комнаты"},
             "en": {0.5: "Studio", 1.0: "1 room", 1.5: "1.5 rooms", 2.0: "2 rooms", 2.5: "2.5 rooms", 3.0: "3 rooms", 3.5: "3.5 rooms", 4.0: "4+ rooms"}}
DEAL_LBL = {"sr": {"rent": "IZDAVANJE", "daily": "NA DAN", "sale": "PRODAJA"},
            "ru": {"rent": "АРЕНДА", "daily": "ПОСУТОЧНО", "sale": "ПРОДАЖА"},
            "en": {"rent": "FOR RENT", "daily": "DAILY", "sale": "FOR SALE"}}
PER_LBL = {"sr": {"rent": " /mes", "daily": " /noć", "sale": ""}, "ru": {"rent": " /мес", "daily": " /ночь", "sale": ""},
           "en": {"rent": " /mo", "daily": " /night", "sale": ""}}


@router.get("/api/listings/{lid}/card.png")
def share_card(lid: int, f: str = "story", lang: str = "sr", db: Session = Depends(get_db)):
    x = db.get(Listing, lid)
    if not x:
        raise HTTPException(404)
    lang = lang if lang in ("sr", "ru", "en") else "sr"
    if f == "og":
        return _og_card(x, lang)
    W, H = (1080, 1920) if f == "story" else (1080, 1350)
    ph = [p for p in (x.photos or [])][:3]
    base = Image.new("RGB", (W, H), (255, 251, 242))
    main = _fetch_img(ph[0]) if ph else None
    top_h = int(H * (0.62 if f == "story" else 0.56))
    if main:
        # blurred photo as the backdrop, the sharp photo on top fading into it — no seam
        base.paste(ImageOps.fit(main, (W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(70)), (0, 0))
        sharp = ImageOps.fit(main, (W, top_h), Image.LANCZOS)
        fade = Image.new("L", (W, top_h), 255)
        fd = ImageDraw.Draw(fade)
        for yy in range(top_h - 260, top_h):
            fd.line([(0, yy), (W, yy)], fill=int(255 * (top_h - yy) / 260))
        base.paste(sharp, (0, 0), fade)
    grad = Image.new("L", (1, H))
    for yy in range(H):
        t = max(0.0, (yy - top_h * 0.7) / (H - top_h * 0.7))
        grad.putpixel((0, yy), int(255 * min(1, t * 1.6)))
    shade = Image.new("RGB", (W, H), (255, 251, 242))
    base = Image.composite(shade, base, grad.resize((W, H)))
    d = ImageDraw.Draw(base)
    # small photo strip
    if f == "story" and len(ph) > 1:
        y0 = top_h - 130
        for i, p in enumerate(ph[1:3]):
            im = _fetch_img(p)
            if im:
                th = ImageOps.fit(im, (180, 180), Image.LANCZOS)
                m = Image.new("L", (180, 180), 0)
                ImageDraw.Draw(m).rounded_rectangle((0, 0, 179, 179), 28, fill=255)
                base.paste(th, (W - 60 - 180 - i * 200, y0), m)
    pad = 72
    y = top_h + (40 if f == "story" else 0)
    tag = DEAL_LBL[lang][x.deal]
    tw = text_w(tag, 30, 800)
    d.rounded_rectangle((pad, y, pad + tw + 44, y + 58), 29, fill=(63, 156, 132))
    draw_text(d, (pad + 22, y + 11), tag, 30, 800, (255, 255, 255))
    y += 90
    price = f"€ {int(x.price or 0):,}".replace(",", ".")
    draw_text(d, (pad, y), price, 132 if f == "story" else 112, 800)
    pw = text_w(price, 132 if f == "story" else 112, 800)
    draw_text(d, (pad + pw + 10, y + (70 if f == "story" else 58)), PER_LBL[lang][x.deal], 46, 500, (110, 96, 85))
    y += 170 if f == "story" else 145
    place = " · ".join(filter(None, [x.district, (x.area or "")[:28] or None]))
    draw_text(d, (pad, y), place or "", 52, 700)
    y += 78
    facts = " · ".join(filter(None, [ROOMS_LBL[lang].get(x.rooms or 0), f"{int(x.m2)} m²" if x.m2 else None,
                                     f"{x.floor}/{x.total_floors}" if x.floor is not None and x.total_floors else None]))
    draw_text(d, (pad, y), facts, 42, 500, (110, 96, 85))
    # brand footer: logo square + short link
    fy = H - (170 if f == "story" else 120)
    d.rounded_rectangle((pad, fy, pad + 56, fy + 56), 10, fill=(252, 195, 165))
    d.rectangle((pad, fy + 30, pad + 24, fy + 56), fill=(63, 156, 132))
    host = SITE_HOST.split(":")[0]
    draw_text(d, (pad + 80, fy + 4), "Kvart", 40, 800)
    link = f"{host}/l/{x.id}"
    draw_text(d, (W - pad - text_w(link, 34, 600), fy + 10), link, 34, 600, (63, 156, 132))
    buf = io.BytesIO()
    base.save(buf, "PNG", optimize=True)
    return Response(buf.getvalue(), media_type="image/png",
                    headers={"Cache-Control": "public, max-age=3600",
                             "Content-Disposition": f'inline; filename="kvart-{x.id}-{f}.png"'})


_og_cache: dict[tuple, tuple[float, bytes]] = {}


def _og_card(x: Listing, lang: str) -> Response:
    """1200×630 link preview (Telegram, WhatsApp, Viber, Facebook): photo right, price and place left."""
    key = (x.id, lang, x.price, (x.photos or [""])[0])
    hit = _og_cache.get(key)
    if hit and time.time() - hit[0] < 6 * 3600:
        return Response(hit[1], media_type="image/jpeg", headers={"Cache-Control": "public, max-age=3600"})
    W, H = 1200, 630
    base = Image.new("RGB", (W, H), (255, 251, 242))
    main = _fetch_img((x.photos or [None])[0]) if x.photos else None
    split = 470
    if main:
        base.paste(ImageOps.fit(main, (W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(60)), (0, 0))
        dark = Image.new("RGB", (W, H), (255, 251, 242))
        base = Image.blend(base, dark, 0.72)
        ph = ImageOps.fit(main, (W - split, H), Image.LANCZOS)
        fade = Image.new("L", (W - split, H), 255)
        fd = ImageDraw.Draw(fade)
        for xx in range(0, 200):
            fd.line([(xx, 0), (xx, H)], fill=int(255 * xx / 200))
        base.paste(ph, (split, 0), fade)
    d = ImageDraw.Draw(base)
    pad = 60
    tag = DEAL_LBL[lang][x.deal]
    tw = text_w(tag, 26, 800)
    d.rounded_rectangle((pad, 70, pad + tw + 40, 70 + 50), 25, fill=(63, 156, 132))
    draw_text(d, (pad + 20, 79), tag, 26, 800, (255, 255, 255))
    price = f"€ {int(x.price or 0):,}".replace(",", ".")
    size = 96 if text_w(price, 96, 800) < split - pad - 20 else 76
    draw_text(d, (pad, 150), price, size, 800)
    per = PER_LBL[lang][x.deal]
    if per:
        draw_text(d, (pad, 150 + size + 12), per.strip(), 34, 500, (110, 96, 85))
    place = x.district or ""
    draw_text(d, (pad, 330), place[:22], 44, 700)
    facts = " · ".join(filter(None, [ROOMS_LBL[lang].get(x.rooms or 0), f"{int(x.m2)} m²" if x.m2 else None]))
    draw_text(d, (pad, 392), facts, 34, 500, (110, 96, 85))
    fy = H - 100
    d.rounded_rectangle((pad, fy, pad + 48, fy + 48), 9, fill=(252, 195, 165))
    d.rectangle((pad, fy + 26, pad + 21, fy + 48), fill=(63, 156, 132))
    draw_text(d, (pad + 66, fy + 2), "Kvart", 36, 800)
    buf = io.BytesIO()
    base.save(buf, "JPEG", quality=86, optimize=True, progressive=True)
    data = buf.getvalue()
    if len(_og_cache) > 500:
        _og_cache.clear()
    _og_cache[key] = (time.time(), data)
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=3600"})


# ----------------------------------------------------------------- embeddable widget

@router.get("/embed/{slug}.js")
def embed_js(slug: str):
    s = re.sub(r"[^a-z0-9-]", "", slug)
    js = (f"(function(){{var d=document,s=d.currentScript,f=d.createElement('iframe');"
          f"f.src='{SITE_URL}/a/{s}?embed=1';f.style.cssText='width:100%;height:640px;border:0;border-radius:16px;overflow:hidden';"
          f"f.loading='lazy';f.title='Kvart';s.parentNode.insertBefore(f,s);}})();")
    return Response(js, media_type="application/javascript", headers={"Cache-Control": "public, max-age=3600"})
