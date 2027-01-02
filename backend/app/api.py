from __future__ import annotations

import json

import httpx
import html
import re
import secrets
import time
from datetime import timedelta
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy import and_, desc, func, select, text
from sqlalchemy.orm import Session

from . import ai, cache, mail, market, pipeline, tgapi, tgtext
from .config import ADMIN_TG_IDS, ROOT, SITE_URL, bot_name
from .db import get_db
from .filters import Filters, describe, polygon_ok, sql_conditions
from .geo import DISTRICTS, district_point
from .models import (AuthSession, Favorite, Listing, LoginCode, RunLog, SavedSearch, Source, User, now)

app = FastAPI(title="Kvart", docs_url=None, redoc_url=None, openapi_url=None)
DIST = ROOT / "frontend" / "dist"
MEDIA = ROOT / "media"
MEDIA.mkdir(exist_ok=True)
app.mount("/media", StaticFiles(directory=MEDIA), name="media")


@app.on_event("startup")
def _startup():
    from .scrape import init_db
    init_db()


# ----------------------------------------------------------------- serialization

def card(x: Listing) -> dict:
    return {
        # the page of a flat opens with what its card knows: the colour over the photo, the address, the deposit
        "edges": {p["u"]: p["c"] for p in (x.photo_qa or [])[:8] if p.get("c")}, "placed": x.lat is not None and _placed(x.city, x), "deposit": x.deposit,
        "id": x.id, "deal": x.deal, "city": x.city, "district": x.district, "area": x.area, "address": x.address,
        "price": x.price, "price_m2": x.price_m2, "m2": x.m2, "rooms": x.rooms, "floor": x.floor,
        "total_floors": x.total_floors, "furnished": x.furnished, "pets": x.pets, "advertiser": x.advertiser,
        "photos": (x.photos or [])[:8], "photo_count": len(x.photos or []), "title": x.title,
        "posted_at": x.posted_at.isoformat() if x.posted_at else None,
        "source": x.source, "source_name": x.source_name, "market_delta": x.market_delta, "dup_count": x.dup_count,
        "lat": x.lat, "lng": x.lng, "geo_exact": x.geo_exact,
        "price_drop": _drop(x),
        "direct": x.source == "user",
        "top": bool(x.top_until and x.top_until > now()), "color": bool(x.color_until and x.color_until > now()),
        "owner": (x.contacts or {}).get("owner") if x.source == "user" else None,
    }


def readable(x: Listing, text_: str | None) -> str | None:
    """People's own words stay as they are; collected texts lose hashtags, links and what the page already shows."""
    return text_ if x.source == "user" else tgtext.tidy(text_) or None


def _drop(x: Listing):
    h = x.price_history or []
    if len(h) >= 2 and x.price and h[-2]["p"] and x.price < h[-2]["p"]:
        return round(h[-2]["p"] - x.price)
    return None


# «best»: freshness, nudged by quality (up to +60h) and by being posted directly on Kvart (+48h)
BEST = text("listings.posted_at + make_interval(hours => (COALESCE(listings.qscore, 45) * 0.6"
            " + CASE WHEN listings.source = 'user' THEN 48 ELSE 0 END"
            # until the crawler has fetched the full-size photos and checked them, the card has only a small preview
            " - CASE WHEN listings.photo_ok IS NULL AND listings.source <> 'user' THEN 96 ELSE 0 END)::int) DESC")
# promoted listings stand first; the card says so
TOP = text("(listings.top_until IS NOT NULL AND listings.top_until > now()) DESC")
SORTS = {
    "best": [TOP, BEST],
    "new": [desc(Listing.posted_at)],
    "price_asc": [Listing.price.asc().nulls_last()],
    "price_desc": [Listing.price.desc().nulls_last()],
    "price_m2": [Listing.price_m2.asc().nulls_last()],
    "deal": [Listing.market_delta.asc().nulls_last()],
    "m2_desc": [Listing.m2.desc().nulls_last()],
}


# ----------------------------------------------------------------- auth

def current_user(authorization: str | None = Header(None), db: Session = Depends(get_db)) -> User | None:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    sess = db.get(AuthSession, authorization[7:])
    return db.get(User, sess.user_id) if sess else None


def is_admin(u: User) -> bool:
    return bool(u.is_admin) or (u.tg_id is not None and u.tg_id in ADMIN_TG_IDS)


def need_user(user: User | None = Depends(current_user)) -> User:
    if not user:
        raise HTTPException(401, "auth")
    if user.banned:
        raise HTTPException(403, "banned")
    return user


def need_admin(user: User = Depends(need_user)) -> User:
    if not is_admin(user):
        raise HTTPException(403, "admin")
    return user


def is_mod(u: User) -> bool:
    return is_admin(u) or bool(u.is_mod)


def need_mod(user: User = Depends(need_user)) -> User:
    if not is_mod(user):
        raise HTTPException(403, "admin")
    return user


def _session_for(db: Session, u: User) -> str:
    tok = secrets.token_urlsafe(32)
    db.add(AuthSession(token=tok, user_id=u.id))
    db.commit()
    return tok


def upsert_user(db: Session, tg: dict) -> User:
    u = db.scalar(select(User).where(User.tg_id == int(tg["id"])))
    name = " ".join(filter(None, [tg.get("first_name"), tg.get("last_name")])) or tg.get("username")
    lang = (tg.get("language_code") or "sr")[:2]
    lang = lang if lang in ("sr", "ru", "en") else ("sr" if lang in ("hr", "bs", "me", "sh") else "en")
    if not u:
        u = User(tg_id=int(tg["id"]), name=name, username=tg.get("username"), lang=lang)
        db.add(u)
    else:
        u.name, u.username = name or u.name, tg.get("username") or u.username
        u.bot_blocked = False
    db.commit()
    return u


def me_dict(u: User) -> dict:
    return {"id": u.id, "name": u.name, "username": u.username, "lang": u.lang,
            "admin": is_admin(u), "mod": is_mod(u), "email": u.email, "tg": u.tg_id is not None, "prefs": u.prefs or {}, "phone": u.phone, "bot": bot_name(), "role": u.role, "onboarded": bool(u.onboarded),
            "partner": bool(u.partner), "slug": u.slug, "avatar": u.avatar}


class TgAuth(BaseModel):
    init_data: str


@app.post("/api/auth/tg")
def auth_tg(body: TgAuth, db: Session = Depends(get_db)):
    tg = tgapi.verify_init_data(body.init_data)
    if not tg:
        raise HTTPException(401, "bad init data")
    u = upsert_user(db, tg)
    return {"token": _session_for(db, u), "user": me_dict(u)}


@app.post("/api/auth/start")
def auth_start(db: Session = Depends(get_db)):
    code = secrets.token_urlsafe(12).replace("-", "x").replace("_", "y")
    db.add(LoginCode(code=code))
    db.commit()
    return {"code": code, "url": f"https://t.me/{bot_name()}?start=login_{code}" if bot_name() else None}


@app.get("/api/auth/poll")
def auth_poll(code: str, db: Session = Depends(get_db)):
    lc = db.get(LoginCode, code)
    if not lc or lc.created_at < now() - timedelta(minutes=15):
        raise HTTPException(410, "expired")
    if not lc.user_id:
        return {"pending": True}
    u = db.get(User, lc.user_id)
    db.delete(lc)
    db.commit()
    return {"token": _session_for(db, u), "user": me_dict(u)}


@app.get("/api/me")
def me(user: User | None = Depends(current_user), db: Session = Depends(get_db)):
    from .more import eur_rsd
    return {"user": me_dict(user) if user else None, "bot": bot_name(), "mail": mail.ready(), "rate": eur_rsd(db)}


class MePatch(BaseModel):
    lang: str


@app.post("/api/me")
def me_patch(body: MePatch, user: User = Depends(need_user), db: Session = Depends(get_db)):
    if body.lang in ("sr", "ru", "en"):
        db.merge(user).lang = body.lang
        db.commit()
    return {"ok": True}


@app.post("/api/logout")
def logout(authorization: str | None = Header(None), db: Session = Depends(get_db)):
    if authorization and authorization.startswith("Bearer "):
        s = db.get(AuthSession, authorization[7:])
        if s:
            db.delete(s)
            db.commit()
    return {"ok": True}


# ----------------------------------------------------------------- search

class SearchBody(BaseModel):
    filters: Filters = Filters()
    sort: str = "new"
    page: int = 1
    limit: int = 24


@app.post("/api/search")
def search(body: SearchBody, db: Session = Depends(get_db)):
    f = body.filters
    conds = sql_conditions(f)
    limit = max(1, min(body.limit, 60))
    order = SORTS.get(body.sort, SORTS["best"]) + [desc(Listing.id)]
    if f.polygon:
        # bbox prefilter in SQL, exact polygon in Python
        rows = db.scalars(select(Listing).where(*conds).order_by(*order).limit(5000)).all()
        rows = [x for x in rows if polygon_ok(f, x.lat, x.lng)]
        total = len(rows)
        items = rows[(body.page - 1) * limit: body.page * limit]
    else:
        total = db.scalar(select(func.count()).select_from(Listing).where(*conds)) or 0
        items = db.scalars(select(Listing).where(*conds).order_by(*order)
                           .offset((body.page - 1) * limit).limit(limit)).all()
    return {"items": [card(x) for x in items], "total": total, "page": body.page,
            "pages": (total + limit - 1) // limit}


@app.post("/api/count")
def count(body: SearchBody, db: Session = Depends(get_db)):
    f = body.filters
    conds = sql_conditions(f)
    if f.polygon:
        pts = db.execute(select(Listing.lat, Listing.lng).where(*conds)).all()
        return {"total": sum(1 for a, b in pts if polygon_ok(f, a, b))}
    return {"total": db.scalar(select(func.count()).select_from(Listing).where(*conds)) or 0}


def _placed(city: str, r) -> bool:
    """A known house or street. Otherwise the stored point is only the middle of the district plus a random step."""
    if r.geo_exact or r.source == "user":
        return True
    a, b = district_point(city, r.district, f"{r.source}:{r.source_id}")
    return abs(a - r.lat) > 1e-6 or abs(b - r.lng) > 1e-6


@app.post("/api/map")
def map_points(body: SearchBody, db: Session = Depends(get_db)):
    f = body.filters
    rows = db.execute(select(Listing.id, Listing.lng, Listing.lat, Listing.price, Listing.market_delta,
                             Listing.geo_exact, Listing.rooms, Listing.district, Listing.source, Listing.source_id)
                      .where(*sql_conditions(f), Listing.lat.is_not(None))
                      .order_by(desc(Listing.posted_at)).limit(8000)).all()
    pts = [[r.id, round(r.lng, 5), round(r.lat, 5), r.price, r.market_delta, _placed(f.city, r), r.rooms, r.district]
           for r in rows if polygon_ok(f, r.lat, r.lng)]
    return {"points": pts}


class IdsBody(BaseModel):
    ids: list[int]


@app.post("/api/listings/batch")
def listings_batch(body: IdsBody, db: Session = Depends(get_db)):
    ids = body.ids[:200]
    rows = {x.id: x for x in db.scalars(select(Listing).where(Listing.id.in_(ids)))}
    return {"items": [dict(card(rows[i]), active=rows[i].active) for i in ids if i in rows]}


def _live_detail(db: Session, x: Listing):
    """Opened before the crawler got to it: fetch full photos/description now (one quick request)."""
    if x.detail_done or (x.detail_tries or 0) >= 4:
        return
    try:
        from .scrape import SITE_SCRAPERS
        from .scrapers import Http
        mod = SITE_SCRAPERS.get(x.source)
        if not mod:
            return
        http = Http(delay=0)
        http.c.timeout = httpx.Timeout(7.0)
        det = mod.detail(http, x.source_id)
        if det:
            pipeline.apply_detail(x, det)
            db.commit()
    except Exception:
        db.rollback()


@app.get("/api/listings/{lid}")
def listing(lid: int, lang: str = "ru", db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    x = db.get(Listing, lid)
    if not x:
        raise HTTPException(404)
    mine = bool(user and (x.owner_id == user.id or is_mod(user)))
    if x.source == "user" and x.status not in ("active", "closed") and not mine:
        raise HTTPException(404)
    if not x.is_canonical and x.group_id:
        canon = db.scalar(select(Listing).where(Listing.group_id == x.group_id, Listing.is_canonical.is_(True)))
        if canon:
            x = canon
    _live_detail(db, x)
    d = card(x)
    if x.source == "user":
        d["contacts"] = {k: v for k, v in (x.contacts or {}).items() if k != "owner"}
        d["status"] = x.status
        d["mine"] = bool(user and x.owner_id == user.id)
    elif x.source == "tg":
        d["contacts"] = tgtext.contacts(x.description or "")
    d.update({
        "photos": x.photos or [], "description": readable(x, x.description), "lang": x.lang, "url": x.url,
        "elevator": x.elevator, "parking": x.parking, "terrace": x.terrace, "ac": x.ac, "heating": x.heating,
        "price_history": x.price_history or [], "active": x.active,
        "first_seen": x.first_seen.isoformat(), "updated_at": x.updated_at.isoformat(),
    })
    tr = (x.translations or {}).get(lang)
    if tr:
        d["translation"] = {**tr, "description": readable(x, tr.get("description"))}
    d["can_translate"] = bool(x.description) and lang != (x.lang or "sr")
    # other sources of the same apartment
    others = db.scalars(select(Listing).where(Listing.group_id == x.group_id, Listing.id != x.id)).all() \
        if x.group_id else []
    d["also_on"] = [{"source": o.source, "source_name": o.source_name, "url": o.url, "price": o.price,
                     "active": o.active} for o in others]
    d["bench"] = market.bench(db, x)
    # district benchmark
    if x.deal != "daily" and x.district:
        med = db.execute(text("""SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY price_m2), count(*)
            FROM listings WHERE active AND is_canonical AND hidden_reason IS NULL AND city=:c AND deal=:d
            AND district=:di AND price_m2 IS NOT NULL"""), {"c": x.city, "d": x.deal, "di": x.district}).first()
        if med and med[1] >= 6:
            d["district_median_m2"] = round(med[0], 1)
            d["district_count"] = med[1]
    # similar
    sim_q = select(Listing).where(
        Listing.city == x.city, Listing.deal == x.deal, Listing.active.is_(True), Listing.is_canonical.is_(True),
        Listing.hidden_reason.is_(None), Listing.id != x.id)
    if x.district:
        sim_q = sim_q.where(Listing.district == x.district)
    if x.price:
        sim_q = sim_q.where(Listing.price.between(x.price * 0.75, x.price * 1.25))
    if x.rooms is not None:
        sim_q = sim_q.where(Listing.rooms.between(x.rooms - 0.5, x.rooms + 0.5))
    d["similar"] = [card(s) for s in db.scalars(sim_q.order_by(desc(Listing.posted_at)).limit(8))]
    return d


@app.post("/api/listings/{lid}/translate")
def translate(lid: int, lang: str, db: Session = Depends(get_db)):
    x = db.get(Listing, lid)
    if not x or lang not in ("sr", "ru", "en"):
        raise HTTPException(404)
    tr = (x.translations or {}).get(lang)
    clean = lambda t: {**t, "description": readable(x, t.get("description"))}      # noqa: E731
    if tr:
        return clean(tr)
    if not cache.allow(f"tr:{lid}", 1, 5):
        raise HTTPException(429)
    tr = ai.translate(x.title or "", x.description or "", lang, x.lang or "sr")
    if not tr:
        raise HTTPException(503, "translation unavailable")
    x.translations = {**(x.translations or {}), lang: tr}
    db.commit()
    return clean(tr)


# ----------------------------------------------------------------- home & meta

SITE_SOURCES = ("4zida", "cityexpert")


@app.get("/api/home")
def home(city: str = "beograd", deal: str = "rent", db: Session = Depends(get_db)):
    key = f"{city}:{deal}"
    hit = cache.get("home:" + key)
    if hit:
        return hit
    f = Filters(city=city, deal=deal)
    base = sql_conditions(f)
    total = db.scalar(select(func.count()).select_from(Listing).where(*base)) or 0
    day = db.scalar(select(func.count()).select_from(Listing).where(*base, Listing.first_seen > now() - timedelta(hours=24))) or 0
    fresh = db.scalars(select(Listing).where(*base).order_by(desc(Listing.posted_at)).limit(12)).all()
    deals = db.scalars(select(Listing).where(*base, Listing.market_delta <= -12, Listing.geo_exact.is_(True),
                                             func.jsonb_array_length(Listing.photos) >= 3)
                       .order_by(desc(Listing.posted_at)).limit(12)).all()
    metric = "price_m2" if deal != "daily" else "price"
    dist = db.execute(text(f"""SELECT district, count(*), percentile_cont(0.5) WITHIN GROUP (ORDER BY {metric}),
            percentile_cont(0.5) WITHIN GROUP (ORDER BY price)
            FROM listings WHERE active AND is_canonical AND hidden_reason IS NULL AND city=:c AND deal=:d
            AND district IS NOT NULL GROUP BY district ORDER BY count(*) DESC"""), {"c": city, "d": deal}).all()
    n_sources = len(SITE_SOURCES) + (db.scalar(select(func.count(func.distinct(Listing.source_name))).where(
        Listing.source == "tg", Listing.active.is_(True))) or 0)
    out = {
        "total": total, "today": day, "sources": n_sources,
        "fresh": [card(x) for x in fresh], "deals": [card(x) for x in deals],
        "districts": [{"name": r[0], "count": r[1], "median_m2": round(r[2] or 0, 1) if deal != "daily" else None,
                       "median_price": round(r[3] or 0)} for r in dist],
    }
    cache.put("home:" + key, out, 120)
    return out


_DIST: dict = {"mtime": 0, "data": {}}


@app.get("/api/districts/{city}")
def districts_geo(city: str):
    """District outlines (OSM; approximate cells where OSM has none) for the filter map."""
    from .boundaries import OUT
    if not OUT.exists():
        raise HTTPException(404, "no boundaries yet")
    m = OUT.stat().st_mtime
    if m != _DIST["mtime"]:
        _DIST.update(mtime=m, data=json.loads(OUT.read_text()))
    fc = _DIST["data"].get(city)
    if not fc:
        raise HTTPException(404, "unknown city")
    return JSONResponse(fc, headers={"Cache-Control": "public, max-age=86400"})


@app.get("/api/meta")
def meta(db: Session = Depends(get_db)):
    counts = db.execute(select(Listing.city, Listing.deal, Listing.district, func.count())
                        .where(Listing.active.is_(True), Listing.is_canonical.is_(True), Listing.hidden_reason.is_(None))
                        .group_by(Listing.city, Listing.deal, Listing.district)).all()
    c: dict = {}
    for city, deal, district, n in counts:
        c.setdefault(city, {}).setdefault(deal, {})[district or ""] = n
    return {
        "districts": {city: [{"name": k, "lat": v[0], "lng": v[1]} for k, v in table.items()]
                      for city, table in DISTRICTS.items()},
        "counts": c, "bot": bot_name(),
    }


# ----------------------------------------------------------------- saved searches

class SearchIn(BaseModel):
    filters: Filters
    name: str | None = None


@app.get("/api/searches")
def searches(user: User = Depends(need_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(SavedSearch).where(SavedSearch.user_id == user.id).order_by(desc(SavedSearch.id))).all()
    out = []
    for r in rows:
        f = Filters(**r.filters)
        new = db.scalar(select(func.count()).select_from(Listing).where(
            *sql_conditions(f), Listing.first_seen > now() - timedelta(hours=24))) if not f.polygon else None
        out.append({"id": r.id, "name": r.name, "filters": r.filters, "active": r.active, "sent": r.sent_count,
                    "new_24h": new, "created_at": r.created_at.isoformat()})
    return {"items": out}


@app.post("/api/searches")
def search_create(body: SearchIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    n = db.scalar(select(func.count()).select_from(SavedSearch).where(SavedSearch.user_id == user.id)) or 0
    if n >= 20:
        raise HTTPException(400, "limit")
    ss = SavedSearch(user_id=user.id, filters=body.filters.model_dump(),
                     name=(body.name or describe(body.filters, user.lang if user.lang in ("sr", "ru", "en") else "sr"))[:160])
    db.add(ss)
    db.commit()
    return {"id": ss.id, "name": ss.name}


class SearchPatch(BaseModel):
    active: bool | None = None
    name: str | None = None


@app.patch("/api/searches/{sid}")
def search_patch(sid: int, body: SearchPatch, user: User = Depends(need_user), db: Session = Depends(get_db)):
    ss = db.get(SavedSearch, sid)
    if not ss or ss.user_id != user.id:
        raise HTTPException(404)
    if body.active is not None:
        ss.active = body.active
    if body.name:
        ss.name = body.name[:160]
    db.commit()
    return {"ok": True}


@app.delete("/api/searches/{sid}")
def search_delete(sid: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    ss = db.get(SavedSearch, sid)
    if not ss or ss.user_id != user.id:
        raise HTTPException(404)
    db.delete(ss)
    db.commit()
    return {"ok": True}


# ----------------------------------------------------------------- favorites

@app.get("/api/favorites")
def favorites(user: User = Depends(need_user), db: Session = Depends(get_db)):
    rows = db.execute(select(Listing).join(Favorite, Favorite.listing_id == Listing.id)
                      .where(Favorite.user_id == user.id).order_by(desc(Favorite.id))).scalars().all()
    return {"items": [dict(card(x), active=x.active) for x in rows]}


@app.post("/api/favorites/{lid:int}")
def fav_add(lid: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    x = db.get(Listing, lid)
    if not x:
        raise HTTPException(404)
    if db.execute(_fav_insert([{"user_id": user.id, "listing_id": lid, "notified_price": x.price}])).rowcount:
        if x.source == "user" and x.owner_id != user.id:
            from .engage import bump_day
            bump_day(db, lid, "favs")
        db.commit()
    return {"ok": True}


@app.delete("/api/favorites/{lid:int}")
def fav_del(lid: int, user: User = Depends(need_user), db: Session = Depends(get_db)):
    f = db.scalar(select(Favorite).where(Favorite.user_id == user.id, Favorite.listing_id == lid))
    if f:
        db.delete(f)
        db.commit()
    return {"ok": True}


@app.post("/api/favorites/sync")
def fav_sync(body: IdsBody, user: User = Depends(need_user), db: Session = Depends(get_db)):
    # sorted: two tabs syncing at once take the rows in one order and do not lock each other
    rows = db.execute(select(Listing.id, Listing.price).where(Listing.id.in_(body.ids[:300])).order_by(Listing.id)).all()
    if rows:
        db.execute(_fav_insert([{"user_id": user.id, "listing_id": i, "notified_price": p} for i, p in rows]))
        db.commit()
    return {"ids": sorted(db.scalars(select(Favorite.listing_id).where(Favorite.user_id == user.id)))}


def _fav_insert(rows: list[dict]):
    """The same flat may be saved from two tabs at the same moment."""
    from sqlalchemy.dialects.postgresql import insert
    return insert(Favorite).values(rows).on_conflict_do_nothing(constraint="uq_fav")


# ----------------------------------------------------------------- admin

class SourceIn(BaseModel):
    handle: str
    city: str | None = None
    deal: str | None = None


@app.get("/api/admin")
def admin(user: User = Depends(need_admin), db: Session = Depends(get_db)):
    src = db.scalars(select(Source).order_by(Source.handle)).all()
    runs = db.scalars(select(RunLog).order_by(desc(RunLog.id)).limit(15)).all()
    by = db.execute(select(Listing.source, Listing.city, Listing.deal, func.count())
                    .where(Listing.active.is_(True), Listing.is_canonical.is_(True), Listing.hidden_reason.is_(None))
                    .group_by(Listing.source, Listing.city, Listing.deal)).all()
    return {
        "ai": {**ai.key_info(), "status": ai.STATUS},
        "sources": [{"id": s.id, "handle": s.handle, "title": s.title, "city": s.city, "deal": s.deal,
                     "active": s.active, "taken": s.taken, "skipped": s.skipped,
                     "last_run": s.last_run.isoformat() if s.last_run else None, "error": s.last_error} for s in src],
        "runs": [{"job": r.job, "started": r.started_at.isoformat(),
                  "finished": r.finished_at.isoformat() if r.finished_at else None,
                  "error": (r.error or "")[-400:]} for r in runs],
        "live": [{"source": a, "city": b, "deal": c, "n": n} for a, b, c, n in by],
        "users": db.scalar(select(func.count()).select_from(User)),
        "searches": db.scalar(select(func.count()).select_from(SavedSearch)),
    }


@app.post("/api/admin/sources")
def admin_source_add(body: SourceIn, user: User = Depends(need_admin), db: Session = Depends(get_db)):
    h = body.handle.strip().replace("https://", "").replace("t.me/", "").replace("s/", "").lstrip("@").strip("/")
    if not h or db.scalar(select(Source).where(Source.handle == h)):
        raise HTTPException(400, "exists")
    db.add(Source(handle=h, city=body.city, deal=body.deal))
    db.commit()
    return {"ok": True}


@app.patch("/api/admin/sources/{sid}")
def admin_source_toggle(sid: int, user: User = Depends(need_admin), db: Session = Depends(get_db)):
    s = db.get(Source, sid)
    if not s:
        raise HTTPException(404)
    s.active = not s.active
    db.commit()
    return {"active": s.active}


# ----------------------------------------------------------------- share pages (OG tags for messengers)

def _index_html() -> str:
    p = DIST / "index.html"
    return p.read_text() if p.exists() else "<!doctype html><html><head></head><body><div id=root></div></body></html>"


@app.get("/l/{lid}", response_class=HTMLResponse)
def share_page(lid: int, db: Session = Depends(get_db)):
    page = _index_html()
    x = db.get(Listing, lid)
    if x:
        per = {"rent": " € в месяц", "daily": " € за ночь", "sale": " €"}[x.deal]
        price = f"{int(x.price):,}".replace(",", ".") + per if x.price else ""
        title = html.escape(f"{price} · {(x.title if x.source == 'user' else None) or 'Квартира'}")
        desc_ = html.escape(", ".join(filter(None, [x.district, x.area, f"{x.m2:g} m²" if x.m2 else None])))
        img = f"{SITE_URL}/api/listings/{x.id}/card.png?f=og&lang=ru&v={int(x.price or 0)}"
        tags = (f'<meta property="og:title" content="{title}"><meta property="og:description" content="{desc_}">'
                f'<meta property="og:image" content="{html.escape(img)}"><meta property="og:image:width" content="1200">'
                f'<meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">'
                f'<title>{title} — Kvart</title>')
        page = re.sub(r'<meta property="og:(title|description|image)"[^>]*>', "", page)
        page = page.replace("<title>Kvart</title>", "").replace("</head>", tags + "</head>", 1)
    return HTMLResponse(page, headers={"Cache-Control": "no-cache"})


@app.get("/a/{slug}", response_class=HTMLResponse)
def agent_page(slug: str, db: Session = Depends(get_db)):
    page = _index_html()
    u = db.scalar(select(User).where(User.slug == slug))
    if u:
        n = db.scalar(select(func.count()).where(Listing.owner_id == u.id, Listing.status == "active")) or 0
        title = html.escape(f"{u.agency or u.name} — {n} квартир на Kvart")
        tags = (f'<meta property="og:title" content="{title}"><meta property="og:description" content="Белград и Нови-Сад">'
                f'<meta property="og:image" content="{SITE_URL}/og.jpg?v=3"><title>{title}</title>')
        page = re.sub(r'<meta property="og:(title|description|image)"[^>]*>', "", page)
        page = page.replace("<title>Kvart</title>", "").replace("</head>", tags + "</head>", 1)
    return HTMLResponse(page, headers={"Cache-Control": "no-cache"})


from .accounts import router as accounts_router  # noqa: E402  (needs the helpers above)
app.include_router(accounts_router)


@app.exception_handler(404)
async def not_found(request: Request, exc):
    if request.url.path.startswith("/api/"):
        return JSONResponse({"detail": "not found"}, status_code=404)
    return HTMLResponse(_index_html(), headers={"Cache-Control": "no-cache"})


# ----------------------------------------------------------------- SEO

@app.get("/robots.txt")
def robots():
    from fastapi.responses import PlainTextResponse
    return PlainTextResponse(f"User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /my\nDisallow: /post\nDisallow: /chats\nDisallow: /profile\nSitemap: {SITE_URL}/sitemap.xml\n")


_sm_cache: list = [0.0, ""]


@app.get("/sitemap.xml")
def sitemap(db: Session = Depends(get_db)):
    from fastapi.responses import Response
    if time.time() - _sm_cache[0] > 3600:
        ids = db.execute(select(Listing.id, Listing.last_seen).where(Listing.active.is_(True), Listing.is_canonical.is_(True),
                                                                     Listing.hidden_reason.is_(None))
                         .order_by(desc(Listing.id)).limit(40000)).all()
        slugs = db.scalars(select(User.slug).where(User.slug.is_not(None), User.banned.is_not(True))).all()
        urls = [f"<url><loc>{SITE_URL}/</loc><changefreq>hourly</changefreq></url>"]
        urls += [f"<url><loc>{SITE_URL}{p}</loc></url>" for p in ("/search", "/map", "/services", "/articles")]
        urls += [f"<url><loc>{SITE_URL}/a/{s}</loc></url>" for s in slugs]
        urls += [f"<url><loc>{SITE_URL}/l/{i}</loc>" + (f"<lastmod>{d.date().isoformat()}</lastmod>" if d else "") + "</url>" for i, d in ids]
        _sm_cache[:] = [time.time(), '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join(urls) + "</urlset>"]
    return Response(_sm_cache[1], media_type="application/xml")


from .engage import router as _engage_router  # noqa: E402
from .kvart import router as _kvart_router  # noqa: E402
from .review import router as _review_router  # noqa: E402

app.include_router(_engage_router)
app.include_router(_kvart_router)
app.include_router(_review_router)
from .more import router as _more_router  # noqa: E402
app.include_router(_more_router)
from .extra import router as _extra_router  # noqa: E402
from .promo import router as _promo_router  # noqa: E402
app.include_router(_extra_router)
app.include_router(_promo_router)
