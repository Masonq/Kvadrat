"""Moderation: duplicate candidates, automatic warnings, the queue, thresholds that change without a deploy."""
from __future__ import annotations

from datetime import timedelta
from difflib import SequenceMatcher

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

from .api import MEDIA, card, readable, need_admin, need_mod
from .db import get_db
from .geo import fold
from .models import DupCheck, Listing, Report, Setting, User, now

router = APIRouter()

# key: (default, min, max, what the admin reads)
SETTINGS = {
    "dup_photo_bits": (8, 0, 24, "Дубли: насколько могут отличаться фото (0 = одинаковые, 64 = разные)"),
    "dup_text_percent": (75, 40, 100, "Дубли: сходство описаний, %"),
    "dup_price_percent": (15, 1, 50, "Дубли: разница в цене, до %"),
    "dup_m2_percent": (7, 1, 30, "Дубли: разница в площади, до %"),
    "price_low_percent": (35, 10, 90, "Подозрительно дёшево: ниже цены района на %"),
    "price_high_percent": (100, 20, 500, "Подозрительно дорого: выше цены района на %"),
    "promo_on": (0, 0, 1, "Продвижение за звёзды Telegram"),
    "promo_top_stars": (250, 1, 2500, "Первым в поиске: цена, звёзд"),
    "promo_top_days": (7, 1, 30, "Первым в поиске: дней"),
    "promo_color_stars": (100, 1, 2500, "Цветная карточка: цена, звёзд"),
    "promo_color_days": (14, 1, 60, "Цветная карточка: дней"),
    "short_text": (120, 50, 1000, "Мало описания: меньше символов"),
}


def settings(db: Session) -> dict[str, float]:
    have = {s.key: s.value for s in db.scalars(select(Setting))}
    return {k: have.get(k, v[0]) for k, v in SETTINGS.items()}


def _norm(s: str | None) -> str:
    return " ".join(fold(s or "").split())


def _phones(x: Listing) -> set[str]:
    out = set()
    for k in ("phone", "whatsapp", "viber"):
        d = "".join(ch for ch in str((x.contacts or {}).get(k) or "") if ch.isdigit())
        if len(d) >= 8:
            out.add(d[-8:])
    return out


def _hash_own(x: Listing):
    if x.phash or not x.photos or not x.photos[0].startswith("/media/"):
        return
    try:
        import imagehash
        from PIL import Image
        x.phash = str(imagehash.phash(Image.open(MEDIA / x.photos[0][len("/media/"):]).convert("RGB")))
    except Exception:
        pass


def find_dups(db: Session, x: Listing) -> int:
    """Hard keys first (same phone or same exact place + same flat), then photo fingerprint and text similarity."""
    cfg = settings(db)
    _hash_own(x)
    db.flush()
    for d in db.scalars(select(DupCheck).where(DupCheck.listing_id == x.id, DupCheck.decision.is_(None))):
        db.delete(d)
    db.flush()
    known = set(db.scalars(select(DupCheck.other_id).where(DupCheck.listing_id == x.id)))
    q = select(Listing).where(Listing.id != x.id, Listing.city == x.city, Listing.deal == x.deal,
                              or_(Listing.active.is_(True), Listing.status == "pending"))
    if x.price:
        k = cfg["dup_price_percent"] / 100
        q = q.where(Listing.price.between(x.price * (1 - k), x.price * (1 + k)))
    if x.m2:
        k = cfg["dup_m2_percent"] / 100
        q = q.where(Listing.m2.between(x.m2 * (1 - k), x.m2 * (1 + k)))
    mine, addr, body = _phones(x), _norm(x.address), _norm(x.description)[:1500]
    found = []
    for c in db.scalars(q.order_by(Listing.id.desc()).limit(1500)):
        if c.id in known:
            continue
        same_place = bool(addr) and any(ch.isdigit() for ch in addr) and addr == _norm(c.address)
        hard = c.m2 == x.m2 and (bool(mine & _phones(c)) or same_place)
        bits = bin(int(x.phash, 16) ^ int(c.phash, 16)).count("1") if x.phash and c.phash else None
        sim = None
        if body and c.description and c.district == x.district:
            m = SequenceMatcher(None, body, _norm(c.description)[:1500], autojunk=False)
            sim = m.ratio() if m.quick_ratio() * 100 >= cfg["dup_text_percent"] else None
        if hard or (bits is not None and bits <= cfg["dup_photo_bits"]) or (sim or 0) * 100 >= cfg["dup_text_percent"]:
            found.append((not hard, bits if bits is not None else 64, DupCheck(listing_id=x.id, other_id=c.id, hard=hard, photo_dist=bits,
                                                                              text_sim=round(sim, 3) if sim else None)))
    found.sort(key=lambda t: t[:2])
    for *_, d in found[:5]:
        db.add(d)
    db.flush()
    return len(found)


def district_medians(db: Session) -> dict:
    rows = db.execute(text("""SELECT city, deal, district, percentile_cont(0.5) WITHIN GROUP (ORDER BY price / NULLIF(m2, 0)) med
        FROM listings WHERE active AND is_canonical AND hidden_reason IS NULL AND m2 > 0 AND price > 0 AND deal <> 'daily'
        GROUP BY 1, 2, 3 HAVING count(*) >= 6""")).all()
    return {(r.city, r.deal, r.district): r.med for r in rows}


def warnings(x: Listing, cfg: dict, med: dict, dups: list) -> list[str]:
    out = []
    if any(d["hard"] for d in dups):
        out.append("Почти наверняка дубликат")
    elif dups:
        out.append("Возможно дубликат")
    if len(x.description or "") < cfg["short_text"]:
        out.append("Мало описания")
    m = med.get((x.city, x.deal, x.district))
    if m and x.price and x.m2:
        delta = (x.price / x.m2 / m - 1) * 100
        if delta <= -cfg["price_low_percent"] or delta >= cfg["price_high_percent"]:
            out.append(f"Подозрительная цена: {'ниже' if delta < 0 else 'выше'} района на {abs(round(delta))}%")
    if not x.district:
        out.append("Адрес вне районов города")
    return out


@router.get("/api/admin/queue")
def queue(show: str = "wait", admin: User = Depends(need_mod), db: Session = Depends(get_db)):
    """wait: own flats to check · old: waiting over 12 h · reports: with complaints · parsed: collected from other sites."""
    q = select(Listing)
    if show in ("wait", "old"):
        q = q.where(Listing.source == "user", Listing.status == "pending")
        if show == "old":
            q = q.where(Listing.updated_at < now() - timedelta(hours=12))
        q = q.order_by(Listing.updated_at)
    elif show == "reports":
        q = q.where(Listing.id.in_(select(Report.listing_id).where(Report.status == "open"))).order_by(Listing.id.desc())
    elif show == "parsed":
        q = q.where(Listing.source != "user", Listing.active.is_(True), Listing.is_canonical.is_(True), Listing.hidden_reason.is_(None)).order_by(Listing.first_seen.desc())
    else:
        raise HTTPException(400)
    rows = db.scalars(q.limit(60)).all()
    ids = [x.id for x in rows]
    cfg, med = settings(db), district_medians(db)
    checks = db.scalars(select(DupCheck).where(DupCheck.listing_id.in_(ids), DupCheck.decision.is_(None))).all() if ids else []
    others = {o.id: o for o in db.scalars(select(Listing).where(Listing.id.in_([d.other_id for d in checks])))} if checks else {}
    reps: dict[int, list] = {}
    for r in db.scalars(select(Report).where(Report.listing_id.in_(ids), Report.status == "open")) if ids else []:
        reps.setdefault(r.listing_id, []).append({"reason": r.reason, "text": r.text, "at": r.created_at.isoformat()})
    people = {u.id: u for u in db.scalars(select(User).where(User.id.in_([x.owner_id for x in rows if x.owner_id])))} if ids else {}
    out = []
    for x in rows:
        dups = [{"id": d.id, "hard": d.hard, "photo_dist": d.photo_dist, "text_sim": d.text_sim,
                 "other": {**card(others[d.other_id]), "description": others[d.other_id].description, "url": others[d.other_id].url}}
                for d in checks if d.listing_id == x.id and d.other_id in others]
        u = people.get(x.owner_id)
        out.append({**card(x), "photos": x.photos or [], "description": readable(x, x.description), "url": x.url, "status": x.status, "active": x.active,
                    "elevator": x.elevator, "parking": x.parking, "terrace": x.terrace, "ac": x.ac, "deposit": x.deposit,
                    "contacts": {k: v for k, v in (x.contacts or {}).items() if k != "owner"}, "waiting_since": x.updated_at.isoformat(),
                    "author": {"id": u.id, "name": u.name, "email": u.email, "since": u.created_at.isoformat(), "trusted": bool(u.trusted)} if u else None,
                    "warnings": warnings(x, cfg, med, dups), "dups": dups, "reports": reps.get(x.id, [])})
    return {"items": out}


class Decision(BaseModel):
    same: bool


@router.post("/api/admin/dups/{did}")
def dup_decide(did: int, body: Decision, admin: User = Depends(need_mod), db: Session = Depends(get_db)):
    d = db.get(DupCheck, did)
    if not d or d.decision:
        raise HTTPException(404)
    d.decision, d.decided_by, d.decided_at = "same" if body.same else "different", admin.id, now()
    x = db.get(Listing, d.listing_id)
    if body.same and x.source == "user" and x.status == "pending":
        from .accounts import moderate_listing
        db.commit()
        moderate_listing(db, x, "reject", "Такое объявление уже есть на Kvart")
    db.commit()
    return {"ok": True}


@router.get("/api/admin/settings")
def settings_get(admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    cur = settings(db)
    stats = dict(db.execute(select(DupCheck.decision, func.count()).where(DupCheck.decision.is_not(None)).group_by(DupCheck.decision)).all())
    return {"items": [{"key": k, "value": cur[k], "min": v[1], "max": v[2], "label": v[3]} for k, v in SETTINGS.items()],
            "decisions": {"same": stats.get("same", 0), "different": stats.get("different", 0)}}


class SettingsIn(BaseModel):
    values: dict[str, float]


@router.post("/api/admin/settings")
def settings_set(body: SettingsIn, admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    for k, v in body.values.items():
        if k not in SETTINGS or not SETTINGS[k][1] <= v <= SETTINGS[k][2]:
            raise HTTPException(400, k)
        db.merge(Setting(key=k, value=v))
    db.commit()
    return settings_get(admin, db)
