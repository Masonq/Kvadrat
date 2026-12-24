"""Ingestion pipeline: upsert, quality, details, duplicates, market score."""
from __future__ import annotations

import io
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from .geo import district_point, haversine_m
from .models import Listing, now

log = logging.getLogger("pipeline")

PRICE_RANGE = {"rent": (80, 20000), "daily": (10, 1500), "sale": (10000, 6_000_000)}
FIELDS = ["url", "source_name", "deal", "city", "district", "area", "address", "price", "m2", "rooms", "floor",
          "total_floors", "furnished", "pets", "elevator", "parking", "terrace", "ac", "heating", "deposit",
          "advertiser", "title", "description", "lang"]


STICKY = ("reports", "moderation")   # set by people, never overwritten by the crawler


def quality(x: Listing) -> str | None:
    if x.hidden_reason in STICKY:
        return x.hidden_reason
    if x.price is None:
        return "no_price"
    lo, hi = PRICE_RANGE[x.deal]
    if not lo <= x.price <= hi:
        return "bad_price"
    if x.m2 is not None and not 10 <= x.m2 <= 1000:
        return "bad_m2"
    if not x.photos:
        return "no_photo"
    if x.city not in ("beograd", "novi-sad"):
        return "no_city"
    if x.geo_exact and x.lat is not None and x.source != "user":
        from .geocode import far
        if far(x.city, x.lat, x.lng):
            return "other_city"         # a house in Zrenjanin from a Belgrade channel
    if x.photo_ok is False and x.source != "user":
        return "bad_photo"
    return None


def _price_m2(x: Listing):
    if x.price and x.m2 and x.deal != "daily":
        x.price_m2 = round(x.price / x.m2, 2)
    else:
        x.price_m2 = None


def set_search_text(x: Listing):
    from .geo import fold
    x.search_text = fold(" ".join(filter(None, [x.title, x.district, x.area, x.address, x.description])))[:6000]


def ensure_point(x: Listing):
    if x.lat is None or x.lng is None:
        x.lat, x.lng = district_point(x.city, x.district, f"{x.source}:{x.source_id}")
        x.geo_exact = False


def upsert(s: Session, d: dict) -> tuple[Listing, bool]:
    """Insert or update one normalized listing. Returns (listing, created)."""
    x = s.scalar(select(Listing).where(Listing.source == d["source"], Listing.source_id == str(d["source_id"])))
    t = now()
    if x is None:
        x = Listing(source=d["source"], source_id=str(d["source_id"]), first_seen=t, last_seen=t, updated_at=t,
                    translations={}, raw={}, price_history=[])
        for k in FIELDS:
            if d.get(k) is not None:
                setattr(x, k, d[k])
        x.photos = d.get("photos") or []
        for k in ("lat", "lng"):
            if d.get(k) is not None:
                setattr(x, k, d[k])
        x.geo_exact = bool(d.get("geo_exact"))
        x.posted_at = d.get("posted_at") or t
        hist = []
        if d.get("previous_price") and d.get("previous_price") != d.get("price"):
            hist.append({"t": (x.posted_at - timedelta(days=1)).isoformat(), "p": d["previous_price"]})
        if d.get("price"):
            hist.append({"t": x.posted_at.isoformat(), "p": d["price"]})
        x.price_history = hist
        x.detail_done = not d.get("needs_detail")
        x.raw = d.get("raw") or {}
        ensure_point(x)
        _price_m2(x)
        x.hidden_reason = quality(x)
        set_search_text(x)
        s.add(x)
        s.flush()
        x.group_id = x.id
        return x, True

    x.last_seen = t
    if not x.active:
        x.active = True
    if d.get("price") and x.price != d["price"]:
        hist = list(x.price_history or [])
        hist.append({"t": t.isoformat(), "p": d["price"]})
        x.price_history = hist[-30:]
        x.price = d["price"]
        x.updated_at = t
        x.notified = x.notified  # price drops are announced separately (future)
    for k in ("m2", "rooms", "district", "area", "furnished", "pets", "elevator", "deposit"):
        if d.get(k) is not None and getattr(x, k) is None:
            setattr(x, k, d[k])
    if d.get("advertiser") and not x.advertiser:
        x.advertiser = d["advertiser"]
    if not x.photos and d.get("photos"):
        x.photos = d["photos"]
    _price_m2(x)
    x.hidden_reason = quality(x)
    return x, False


def apply_detail(x: Listing, det: dict):
    x.detail_tries = (x.detail_tries or 0) + 1
    if det.get("gone"):
        x.active = False
        x.detail_done = True
        return
    for k, v in det.items():
        if v is None or k == "photos":
            continue
        if k == "price":
            if v and v != x.price:
                hist = list(x.price_history or [])
                hist.append({"t": now().isoformat(), "p": v})
                x.price_history = hist[-30:]
                x.price = v
            continue
        if k == "description" and not v.strip():
            continue
        if k == "description" and x.description and v != x.description:
            x.translations = {}
        setattr(x, k, v)
    if det.get("photos") and det["photos"] != x.photos:
        x.photos = det["photos"]
        x.photo_ok, x.photo_qa = None, None     # new photo set → check again
    if det.get("lat"):
        x.geo_exact = True
    ensure_point(x)
    _price_m2(x)
    x.hidden_reason = quality(x)
    set_search_text(x)
    x.detail_done = True
    x.updated_at = now()


# ------------------------------------------------------------------ duplicates

def phash_of(http, url: str) -> str | None:
    import imagehash
    from PIL import Image

    from .scrapers.telegram import media_path
    try:
        p = media_path(url)
        if p:
            im = Image.open(p)
        else:
            r = http.get(url)
            if r is None or r.status_code != 200:
                return None
            im = Image.open(io.BytesIO(r.content))
        return str(imagehash.phash(im.convert("RGB")))
    except Exception:
        return None


def _ham(a: str, b: str) -> int:
    return bin(int(a, 16) ^ int(b, 16)).count("1")


def _close(a: float | None, b: float | None, tol: float) -> bool:
    return a is not None and b is not None and abs(a - b) <= tol * max(a, b)


def is_dup(a: Listing, b: Listing) -> bool:
    if a.deal != b.deal or a.city != b.city:
        return False
    if a.phash and b.phash and _ham(a.phash, b.phash) <= 5 and _close(a.price, b.price, 0.15):
        return True
    same_shape = _close(a.m2, b.m2, 0.04) and _close(a.price, b.price, 0.06) and (
        a.rooms is None or b.rooms is None or a.rooms == b.rooms)
    if not same_shape:
        return False
    if a.geo_exact and b.geo_exact:
        return haversine_m(a.lat, a.lng, b.lat, b.lng) < 120
    # one side without exact point (Telegram): demand the same district and an exact m2/price match
    return bool(a.district) and a.district == b.district and a.m2 == b.m2 and a.price == b.price


def _canon_score(x: Listing):
    return (x.active, x.hidden_reason is None, x.source == "user", x.photo_ok is not False, x.geo_exact,
            (x.qscore or 0) // 10, len(x.photos or []) >= 3,
            len(x.description or ""), len(x.photos or []), -x.id)


def regroup(s: Session, group_id: int):
    members = s.scalars(select(Listing).where(Listing.group_id == group_id)).all()
    if not members:
        return
    best = max(members, key=_canon_score)
    for m in members:
        m.is_canonical = m.id == best.id
        m.dup_count = len(members) - 1
    # the canonical inherits facts missing on it
    for m in members:
        if m is best:
            continue
        for k in ("advertiser", "pets", "furnished", "floor", "total_floors", "description"):
            if getattr(best, k) in (None, "") and getattr(m, k) not in (None, ""):
                setattr(best, k, getattr(m, k))


def dedup_pending(s: Session, http, limit: int = 400) -> int:
    pending = s.scalars(select(Listing).where(Listing.dedup_done.is_(False), Listing.detail_done.is_(True))
                        .order_by(Listing.id).limit(limit)).all()
    merged = 0
    for x in pending:
        if x.source == "tg" and not x.phash and x.photos:
            x.phash = phash_of(http, x.photos[0])
        q = select(Listing).where(Listing.id != x.id, Listing.city == x.city, Listing.deal == x.deal,
                                  Listing.active.is_(True), Listing.group_id != x.group_id)
        if x.price:
            q = q.where(Listing.price.between(x.price * 0.85, x.price * 1.15))
        if x.m2:
            q = q.where(Listing.m2.between(x.m2 * 0.95, x.m2 * 1.05))
        if x.rooms is not None:
            q = q.where((Listing.rooms == x.rooms) | Listing.rooms.is_(None))
        found = None
        hashed = 0
        for c in s.scalars(q.limit(600)):
            if c.source == x.source and c.source != "tg":
                continue  # same site never duplicates itself by id
            if x.phash and not c.phash and c.photos and hashed < 8 and x.district and c.district == x.district:
                c.phash = phash_of(http, c.photos[0])
                hashed += 1
            if is_dup(x, c):
                found = c
                break
        if found:
            old = x.group_id
            x.group_id = found.group_id
            s.flush()
            regroup(s, found.group_id)
            if old != found.group_id:
                regroup(s, old)
            merged += 1
        x.dedup_done = True
    return merged


# ------------------------------------------------------------------ market

def recompute_market(s: Session) -> dict:
    """market_delta = % difference vs median of comparable listings (district for €/m², rooms for daily)."""
    s.execute(text("""
        WITH base AS (
          SELECT id, city, deal, district, price, price_m2, rooms FROM listings
          WHERE active AND is_canonical AND hidden_reason IS NULL
        ),
        d AS (
          SELECT city, deal, district, percentile_cont(0.5) WITHIN GROUP (ORDER BY price_m2) AS med, count(*) n
          FROM base WHERE price_m2 IS NOT NULL AND deal <> 'daily' GROUP BY 1,2,3
        ),
        c AS (
          SELECT city, deal, percentile_cont(0.5) WITHIN GROUP (ORDER BY price_m2) AS med
          FROM base WHERE price_m2 IS NOT NULL AND deal <> 'daily' GROUP BY 1,2
        ),
        r AS (
          SELECT city, LEAST(COALESCE(rooms, 1), 4) rb, percentile_cont(0.5) WITHIN GROUP (ORDER BY price) AS med, count(*) n
          FROM base WHERE deal = 'daily' GROUP BY 1,2
        )
        UPDATE listings l SET market_delta = sub.delta FROM (
          SELECT b.id,
            CASE
              WHEN b.deal <> 'daily' AND b.price_m2 IS NOT NULL AND d.n >= 6 THEN round(((b.price_m2 / d.med - 1) * 100)::numeric, 1)
              WHEN b.deal <> 'daily' AND b.price_m2 IS NOT NULL AND c.med IS NOT NULL THEN NULL
              WHEN b.deal = 'daily' AND r.n >= 6 THEN round(((b.price / r.med - 1) * 100)::numeric, 1)
              ELSE NULL END AS delta
          FROM base b
          LEFT JOIN d ON d.city=b.city AND d.deal=b.deal AND d.district IS NOT DISTINCT FROM b.district
          LEFT JOIN c ON c.city=b.city AND c.deal=b.deal
          LEFT JOIN r ON r.city=b.city AND b.deal='daily' AND r.rb = LEAST(COALESCE(b.rooms, 1), 4)
        ) sub WHERE l.id = sub.id AND l.market_delta IS DISTINCT FROM sub.delta
    """))
    return {}


def deactivate_stale(s: Session) -> int:
    t = now()
    n = 0
    # Telegram posts have no "removed" signal: expire by age
    for deal, days in (("rent", 21), ("daily", 14), ("sale", 45)):
        r = s.execute(update(Listing).where(Listing.source == "tg", Listing.deal == deal, Listing.active.is_(True),
                                            Listing.posted_at < t - timedelta(days=days)).values(active=False))
        n += r.rowcount or 0
    return n


def mark_unseen_inactive(s: Session, source: str, city: str, deal: str, started: datetime) -> int:
    """After a FULL crawl of (source, city, deal): whatever was not seen is gone."""
    r = s.execute(update(Listing).where(Listing.source == source, Listing.city == city, Listing.deal == deal,
                                        Listing.active.is_(True), Listing.last_seen < started)
                  .values(active=False))
    return r.rowcount or 0


def utc(dt: datetime | None) -> datetime | None:
    if dt and dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt
