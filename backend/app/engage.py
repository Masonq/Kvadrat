"""Engagement: reports, per-day owner stats, admin pings, price-drop alerts for favourites."""
from __future__ import annotations

import hashlib
import logging
import time
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from . import tgapi
from .api import card, current_user, need_mod, need_user
from .config import ADMIN_TG_IDS, SITE_URL
from .db import get_db
from .models import Favorite, Listing, ListingDay, Report, User, now

log = logging.getLogger("engage")
router = APIRouter()

SOURCES = ("feed", "map", "search", "tg", "share", "widget", "agent", "bot", "direct")
REASONS = ("scam", "gone", "price", "photos", "agent", "other")
AUTO_HIDE = 3   # distinct «scam» / «gone» reports hide a listing until an admin looks


# ----------------------------------------------------------------- admin pings

def notify_admins(text: str, buttons: list | None = None):
    from .db import session_scope
    with session_scope() as s:
        ids = set(s.scalars(select(User.tg_id).where(User.is_admin.is_(True), User.tg_id.is_not(None))))
    for aid in ids | set(ADMIN_TG_IDS):
        tgapi.call("sendMessage", chat_id=aid, text=text, parse_mode="HTML", disable_web_page_preview=True,
                   **({"reply_markup": {"inline_keyboard": buttons}} if buttons else {}))


def ping_pending(x: Listing, u: User):
    """New apartment waiting for moderation → admin gets it with one-tap buttons."""
    who = u.agency or u.name or (f"@{u.username}" if u.username else f"id {u.id}")
    price = f"€ {x.price:,}".replace(",", " ") if x.price else "—"
    text = (f"🆕 <b>На проверке</b>\n{x.title or ''}\n{price} · {x.district or x.city}\n{who}"
            f"{' · partner' if u.partner else ''}\n\n{(x.description or '')[:300]}")
    notify_admins(text, [[{"text": "✅ Одобрить", "callback_data": f"mod:ok:{x.id}"}],
                         [{"text": "Открыть", "url": f"{SITE_URL}/l/{x.id}"}, {"text": "Админка", "url": f"{SITE_URL}/admin"}]])


# ----------------------------------------------------------------- per-day counters

def bump_day(db: Session, lid: int, field: str, src: str | None = None):
    today = date.today()
    stmt = insert(ListingDay).values(listing_id=lid, day=today, impressions=0, views=0, contacts=0, favs=0, src={})
    db.execute(stmt.on_conflict_do_nothing(index_elements=["listing_id", "day"]))
    row = db.get(ListingDay, (lid, today))
    setattr(row, field, (getattr(row, field) or 0) + 1)
    if src:
        s = dict(row.src or {})
        s[src] = s.get(src, 0) + 1
        row.src = s


_seen: dict[str, float] = {}


def _who(req: Request, user: User | None) -> str:
    if user:
        return f"u{user.id}"
    ip = req.headers.get("x-real-ip") or req.headers.get("x-forwarded-for", "").split(",")[0] or (req.client.host if req.client else "")
    return "i" + hashlib.sha256((ip + (req.headers.get("user-agent") or "")).encode()).hexdigest()[:20]


class Track(BaseModel):
    kind: str = "view"          # impression | view
    src: str | None = None


@router.post("/api/listings/{lid}/track")
def track(lid: int, body: Track, req: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    x = db.get(Listing, lid)
    if not x or x.source != "user" or (user and x.owner_id == user.id):
        return {"ok": True}
    kind = "impressions" if body.kind == "impression" else "views"
    # one count per person per listing per kind every 30 min — reloads and swipes back don't inflate numbers
    k = f"{_who(req, user)}:{lid}:{kind}"
    t = time.time()
    if t - _seen.get(k, 0) < 1800:
        return {"ok": True}
    _seen[k] = t
    if len(_seen) > 200_000:
        for kk in [kk for kk, v in _seen.items() if t - v > 1800]:
            _seen.pop(kk, None)
    src = body.src if body.src in SOURCES else "direct"
    if kind == "views":
        x.views = (x.views or 0) + 1
    bump_day(db, lid, kind, src if kind == "views" else None)
    db.commit()
    return {"ok": True}


@router.get("/api/my/stats")
def my_stats(days: int = 30, user: User = Depends(need_user), db: Session = Depends(get_db)):
    days = max(7, min(days, 90))
    start = date.today() - timedelta(days=days - 1)
    ids = list(db.scalars(select(Listing.id).where(Listing.owner_id == user.id)))
    rows = db.scalars(select(ListingDay).where(ListingDay.listing_id.in_(ids), ListingDay.day >= start)).all() if ids else []
    by_day = {start + timedelta(days=i): {"impressions": 0, "views": 0, "contacts": 0, "favs": 0} for i in range(days)}
    src: dict[str, int] = {}
    per: dict[int, dict] = {}
    for r in rows:
        d = by_day.setdefault(r.day, {"impressions": 0, "views": 0, "contacts": 0, "favs": 0})
        p = per.setdefault(r.listing_id, {"impressions": 0, "views": 0, "contacts": 0, "favs": 0})
        for f in ("impressions", "views", "contacts", "favs"):
            d[f] += getattr(r, f) or 0
            p[f] += getattr(r, f) or 0
        for k, v in (r.src or {}).items():
            src[k] = src.get(k, 0) + v
    series = [{"day": k.isoformat(), **v} for k, v in sorted(by_day.items())]
    total = {f: sum(s[f] for s in series) for f in ("impressions", "views", "contacts", "favs")}
    # previous period for the trend arrows
    prev_start = start - timedelta(days=days)
    prev = db.execute(select(func.coalesce(func.sum(ListingDay.views), 0), func.coalesce(func.sum(ListingDay.contacts), 0))
                      .where(ListingDay.listing_id.in_(ids), ListingDay.day >= prev_start, ListingDay.day < start)).first() if ids else (0, 0)
    return {"days": days, "series": series, "total": total, "prev": {"views": prev[0], "contacts": prev[1]},
            "sources": sorted(src.items(), key=lambda kv: -kv[1]), "per": {str(k): v for k, v in per.items()}}


# ----------------------------------------------------------------- reports

class ReportIn(BaseModel):
    reason: str
    text: str | None = None


@router.post("/api/listings/{lid}/report")
def report(lid: int, body: ReportIn, req: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    x = db.get(Listing, lid)
    if not x:
        raise HTTPException(404)
    if body.reason not in REASONS:
        raise HTTPException(400)
    who = _who(req, user)
    if db.scalar(select(Report.id).where(Report.listing_id == lid, Report.who == who)):
        return {"ok": True, "dup": True}
    db.add(Report(listing_id=lid, user_id=user.id if user else None, who=who, reason=body.reason,
                  text=(body.text or "").strip()[:600] or None))
    db.flush()
    serious = db.scalar(select(func.count(func.distinct(Report.who))).where(
        Report.listing_id == lid, Report.status == "open", Report.reason.in_(("scam", "gone")))) or 0
    hidden = False
    if serious >= AUTO_HIDE and x.active and not x.hidden_reason:
        x.hidden_reason = "reports"
        hidden = True
    db.commit()
    label = {"scam": "⚠️ Prevara", "gone": "Izdat / prodat", "price": "Pogrešna cena", "photos": "Pogrešne slike",
             "agent": "Agencija kao vlasnik", "other": "Drugo"}[body.reason]
    notify_admins(f"🚩 <b>Prijava</b>: {label}\n{x.title or ''} · {x.source}\n{(body.text or '')[:300]}"
                  + ("\n\n<b>Oglas je automatski sakriven</b> (3 prijave)" if hidden else ""),
                  [[{"text": "Открыть", "url": f"{SITE_URL}/l/{x.id}"}, {"text": "Админка", "url": f"{SITE_URL}/admin"}]])
    return {"ok": True}


@router.get("/api/admin/reports")
def reports(admin: User = Depends(need_mod), db: Session = Depends(get_db)):
    rows = db.scalars(select(Report).where(Report.status == "open").order_by(Report.id.desc()).limit(200)).all()
    out: dict[int, dict] = {}
    for r in rows:
        g = out.get(r.listing_id)
        if not g:
            x = db.get(Listing, r.listing_id)
            g = out[r.listing_id] = {"listing": dict(card(x), active=x.active, hidden_reason=x.hidden_reason), "items": []}
        g["items"].append({"id": r.id, "reason": r.reason, "text": r.text, "at": r.created_at.isoformat()})
    return {"groups": list(out.values())}


class ReportAct(BaseModel):
    action: str   # dismiss | hide | restore


@router.post("/api/admin/reports/{lid}")
def report_act(lid: int, body: ReportAct, admin: User = Depends(need_mod), db: Session = Depends(get_db)):
    x = db.get(Listing, lid)
    if not x:
        raise HTTPException(404)
    if body.action == "hide":
        x.active = False
        x.hidden_reason = "reports"
        if x.source == "user":
            x.status = "rejected"
            x.reject_reason = "По жалобам пользователей"
    elif body.action in ("dismiss", "restore") and x.hidden_reason == "reports":
        x.hidden_reason = None
    for r in db.scalars(select(Report).where(Report.listing_id == lid, Report.status == "open")):
        r.status = "done"
    db.commit()
    return {"ok": True}


# ----------------------------------------------------------------- price drops on favourites

DROP_T = {
    "sr": ("📉 <b>Pojeftinio je stan iz izabranih</b>", "bilo", "Otvori"),
    "ru": ("📉 <b>Подешевела квартира из избранного</b>", "было", "Открыть"),
    "en": ("📉 <b>A saved apartment got cheaper</b>", "was", "Open"),
}


def price_drops(limit: int = 200) -> dict:
    """Called from the crawler tick: compares each favourite with the price the user last saw."""
    from .db import session_scope
    sent = seeded = 0
    with session_scope() as s:
        rows = s.execute(select(Favorite, Listing, User).join(Listing, Listing.id == Favorite.listing_id)
                         .join(User, User.id == Favorite.user_id)
                         .where(Listing.active.is_(True), Listing.price.is_not(None))
                         .where((Favorite.notified_price.is_(None)) | (Listing.price < Favorite.notified_price))
                         .limit(limit * 3)).all()
        for fav, x, u in rows:
            if fav.notified_price is None:
                fav.notified_price = x.price
                seeded += 1
                continue
            old = fav.notified_price
            fav.notified_price = x.price
            if old - x.price < max(old * 0.02, 5 if x.deal != "sale" else 500):
                continue     # tiny changes are noise
            if u.price_alerts is False or (u.prefs or {}).get("prices") is False or sent >= limit:
                continue
            from .kvart import add_notice
            add_notice(s, u.id, "price", "Квартира из избранного подешевела", ("Было {} €, стало {} €", *(f"{v:,.0f}".replace(",", " ") for v in (old, x.price))), f"/l/{x.id}")
            if not u.tg_id:
                continue
            t = DROP_T.get(u.lang, DROP_T["sr"])
            pct = round((old - x.price) / old * 100)
            text = (f"{t[0]}\n\n{x.title or ''}\n<b>€ {x.price:,}</b>  <s>€ {old:,}</s>  −{pct}%\n{x.district or ''}"
                    .replace(",", " "))
            r = tgapi.call("sendMessage", chat_id=u.tg_id, text=text, parse_mode="HTML",
                           reply_markup={"inline_keyboard": [[{"text": t[2], "url": f"{SITE_URL}/l/{x.id}?src=bot"}]]})
            sent += int(bool(r))
    return {"sent": sent, "seeded": seeded}

