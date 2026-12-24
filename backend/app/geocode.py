"""Exact map points for listings that carry a street address (OpenStreetMap / Nominatim).

Street + house number → exact point (geo_exact=True). Street only → the street's point, still
shown as an approximate area. Results are cached per address; a hit is accepted only inside the
listing's city and not far from its district, so a «Kralja Petra» in another town never wins.
"""
from __future__ import annotations

import re
import time

import httpx
from sqlalchemy import select

from .db import session_scope
from .geo import BEOGRAD, NOVI_SAD, fold, haversine_m
from .models import GeoCache, Listing

URL = "https://nominatim.openstreetmap.org/search"
UA = {"User-Agent": "Kvart/1.0 (apartment search for Serbia; https://github.com/Masonq/Kvadrat)"}
CITY = {"beograd": ("Beograd", 44.8125, 20.4612, 30_000), "novi-sad": ("Novi Sad", 45.2551, 19.8452, 14_000)}
DISTRICTS = {"beograd": BEOGRAD, "novi-sad": NOVI_SAD}
HOUSE_NO = re.compile(r"\b\d{1,3}[a-zA-Z]?\b")
JUNK = re.compile(r"\b(lokacija|centar|blizu|kod|near|okolina|ul\.?|ulica)\b", re.I)


def clean(addr: str) -> str | None:
    a = re.sub(r"\s+", " ", JUNK.sub(" ", addr or "")).strip(" ,.-")
    # needs a real street name (letters), not just a neighbourhood word
    return a if len(re.sub(r"[^A-Za-zА-Яа-яČĆŠŽĐčćšžđ]", "", a)) >= 4 else None


def lookup(client: httpx.Client, s, addr: str, city: str, district: str | None):
    name, clat, clng, radius = CITY[city]
    key = f"{fold(addr)}|{city}"
    hit = s.get(GeoCache, key)
    if hit is not None:
        return hit
    has_no = bool(HOUSE_NO.search(addr))
    r = client.get(URL, params={"street": addr, "city": name, "country": "Serbia", "format": "jsonv2",
                                "limit": 5, "addressdetails": 0, "countrycodes": "rs"})
    time.sleep(1.1)  # Nominatim policy: max 1 request per second
    best = None
    if r.status_code == 200:
        d = DISTRICTS[city].get(district or "")
        for it in r.json():
            lat, lng = float(it["lat"]), float(it["lon"])
            if haversine_m(lat, lng, clat, clng) > radius:
                continue
            if d and haversine_m(lat, lng, d[0], d[1]) > 6_000:
                continue
            exact = has_no and (it.get("addresstype") in ("building", "house", "place") or it.get("type") in ("house", "apartments", "residential", "yes"))
            best = (lat, lng, exact)
            break
    hit = GeoCache(q=key, lat=best[0] if best else None, lng=best[1] if best else None, exact=bool(best and best[2]))
    s.add(hit)
    s.flush()
    return hit


def links(limit: int = 400, seconds: int = 120) -> dict:
    """Telegram posts carry a Google Maps link: the exact house without any guessing."""
    from . import tgtext
    stats = {"tried": 0, "exact": 0, "far": 0, "miss": 0}
    t0 = time.time()
    with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, timeout=10) as client:
        with session_scope() as s:
            ids = [x.id for x in s.scalars(select(Listing).where(Listing.source == "tg", Listing.active.is_(True), Listing.geo_exact.is_not(True))
                                           .order_by(Listing.id.desc()).limit(3000)) if not (x.raw or {}).get("gl") and tgtext.LINK.search(x.description or "")][:limit]
        for lid in ids:
            if time.time() - t0 > seconds:
                break
            stats["tried"] += 1
            with session_scope() as s:
                x = s.get(Listing, lid)
                try:
                    p, addr = tgtext.resolve(client, x.description or "")
                except httpx.HTTPError:
                    stats["miss"] += 1
                    continue            # the network: try again next time
                x.raw = {**(x.raw or {}), "gl": 1}
                if p:
                    place(x, *p)
                    stats["far" if x.hidden_reason == "other_city" else "exact"] += 1
                else:
                    if addr and not x.address:
                        x.address = addr[:200]
                        x.geo_tried = None
                    stats["miss"] += 1
            time.sleep(0.15)
    return stats


def far(city: str, lat: float, lng: float) -> bool:
    _, clat, clng, radius = CITY[city]
    return haversine_m(lat, lng, clat, clng) > radius * 1.3


def place(x: Listing, lat: float, lng: float):
    from . import api  # noqa: F401 — has to be loaded before accounts
    from .accounts import district_at
    from .pipeline import quality
    x.lat, x.lng, x.geo_exact = lat, lng, True
    if not far(x.city, lat, lng):
        x.district = district_at(x.city, lat, lng) or x.district
    x.hidden_reason = quality(x)


def run(limit: int = 60) -> dict:
    stats = {"tried": 0, "exact": 0, "street": 0, "miss": 0}
    t0 = time.time()
    with httpx.Client(headers=UA, timeout=20, follow_redirects=True) as client, session_scope() as s:
        rows = s.scalars(select(Listing).where(
            Listing.active.is_(True), Listing.address.is_not(None), Listing.geo_exact.is_not(True), Listing.geo_tried.is_not(True),
        ).order_by(Listing.posted_at.desc().nulls_last()).limit(limit)).all()
        for x in rows:
            if time.time() - t0 > 150:  # keep the 10-minute tick short
                break
            x.geo_tried = True
            addr = clean(x.address or "")
            if not addr:
                continue
            stats["tried"] += 1
            try:
                g = lookup(client, s, addr, x.city, x.district)
            except Exception:
                stats["miss"] += 1
                continue
            if g.lat is None:
                stats["miss"] += 1
                continue
            x.lat, x.lng = g.lat, g.lng
            if g.exact:
                x.geo_exact = True
                stats["exact"] += 1
            else:
                stats["street"] += 1
            s.flush()
    return stats
