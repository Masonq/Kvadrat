"""Search filters: one schema, two implementations (SQL for the feed, Python for notifications)."""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, func, or_

from .geo import fold, point_in_polygon
from .models import Listing

BELOW_MARKET = -7.0  # % below district median


AMENITIES = ("elevator", "parking", "terrace", "ac", "pets")


class Filters(BaseModel):
    deal: str = "rent"
    city: str = "beograd"
    districts: list[str] = Field(default_factory=list)
    price_min: float | None = None
    price_max: float | None = None
    rooms: list[float] = Field(default_factory=list)   # 4 means 4+
    m2_min: float | None = None
    m2_max: float | None = None
    not_first: bool = False
    not_last: bool = False
    furnished: list[str] = Field(default_factory=list)  # yes | semi | no
    pets: bool = False
    owner: bool = False
    direct: bool = False      # only flats posted on Kvart by owners / agents
    below_market: bool = False
    exact_geo: bool = False
    amenities: list[str] = Field(default_factory=list)   # keys of AMENITIES, all of them must be there
    with_photo: bool = False
    polygon: list[list[float]] = Field(default_factory=list)  # [[lng, lat], ...]
    q: str = ""

    @field_validator("deal")
    @classmethod
    def _deal(cls, v):
        return v if v in ("sale", "rent", "daily") else "rent"

    @field_validator("city")
    @classmethod
    def _city(cls, v):
        return v if v in ("beograd", "novi-sad") else "beograd"

    @field_validator("polygon")
    @classmethod
    def _poly(cls, v):
        v = [p[:2] for p in v if isinstance(p, (list, tuple)) and len(p) >= 2][:400]
        return v if len(v) >= 3 else []

    def bbox(self):
        if not self.polygon:
            return None
        xs = [p[0] for p in self.polygon]
        ys = [p[1] for p in self.polygon]
        return min(xs), min(ys), max(xs), max(ys)


def sql_conditions(f: Filters) -> list[Any]:
    L = Listing
    c = [L.city == f.city, L.deal == f.deal, L.active.is_(True), L.is_canonical.is_(True), L.hidden_reason.is_(None)]
    if f.districts:
        c.append(L.district.in_(f.districts))
    if f.price_min is not None:
        c.append(L.price >= f.price_min)
    if f.price_max is not None:
        c.append(L.price <= f.price_max)
    if f.rooms:
        parts = []
        exact = [r for r in f.rooms if r < 4]
        if exact:
            parts.append(L.rooms.in_(exact))
        if any(r >= 4 for r in f.rooms):
            parts.append(L.rooms >= 4)
        c.append(or_(*parts))
    if f.m2_min is not None:
        c.append(L.m2 >= f.m2_min)
    if f.m2_max is not None:
        c.append(L.m2 <= f.m2_max)
    if f.not_first:
        c.append(or_(L.floor.is_(None), L.floor > 0))
    if f.not_last:
        c.append(or_(L.floor.is_(None), L.total_floors.is_(None), L.floor < L.total_floors))
    if f.furnished:
        c.append(L.furnished.in_(f.furnished))
    if f.pets:
        c.append(L.pets.is_(True))
    if f.owner:
        c.append(L.advertiser == "owner")
    if f.direct:
        c.append(L.source == "user")
    if f.below_market:
        c.append(L.market_delta <= BELOW_MARKET)
    for a in f.amenities:
        if a in AMENITIES:
            c.append(getattr(L, a).is_(True))
    if f.with_photo:
        c.append(func.jsonb_array_length(L.photos) > 0)
    if f.exact_geo:
        c.append(L.geo_exact.is_(True))
    bb = f.bbox()
    if bb:
        c.append(and_(L.lng >= bb[0], L.lat >= bb[1], L.lng <= bb[2], L.lat <= bb[3]))
    if f.q.strip():
        for word in fold(f.q).split()[:6]:
            c.append(L.search_text.contains(word, autoescape=True))
    return c


def polygon_ok(f: Filters, lat, lng) -> bool:
    if not f.polygon:
        return True
    if lat is None or lng is None:
        return False
    return point_in_polygon(lng, lat, f.polygon)


def matches(x: Listing, f: Filters) -> bool:
    """Python mirror of sql_conditions (used to decide notifications)."""
    if x.city != f.city or x.deal != f.deal or not x.active or not x.is_canonical or x.hidden_reason:
        return False
    if f.districts and x.district not in f.districts:
        return False
    if f.price_min is not None and (x.price is None or x.price < f.price_min):
        return False
    if f.price_max is not None and (x.price is None or x.price > f.price_max):
        return False
    if f.rooms:
        if x.rooms is None:
            return False
        if not (x.rooms in [r for r in f.rooms if r < 4] or (any(r >= 4 for r in f.rooms) and x.rooms >= 4)):
            return False
    if f.m2_min is not None and (x.m2 is None or x.m2 < f.m2_min):
        return False
    if f.m2_max is not None and (x.m2 is None or x.m2 > f.m2_max):
        return False
    if f.not_first and x.floor is not None and x.floor <= 0:
        return False
    if f.not_last and x.floor is not None and x.total_floors is not None and x.floor >= x.total_floors:
        return False
    if f.furnished and x.furnished not in f.furnished:
        return False
    if f.pets and x.pets is not True:
        return False
    if f.owner and x.advertiser != "owner":
        return False
    if f.direct and x.source != "user":
        return False
    if f.below_market and (x.market_delta is None or x.market_delta > BELOW_MARKET):
        return False
    if any(a in AMENITIES and getattr(x, a) is not True for a in f.amenities):
        return False
    if f.with_photo and not x.photos:
        return False
    if f.exact_geo and not x.geo_exact:
        return False
    if not polygon_ok(f, x.lat, x.lng):
        return False
    if f.q.strip():
        hay = x.search_text or fold(" ".join(filter(None, [x.title, x.district, x.area, x.address, x.description])))
        if any(w not in hay for w in fold(f.q).split()[:6]):
            return False
    return True


def describe(f: Filters, lang: str = "sr") -> str:
    """Short human name for a saved search."""
    deal = {"sr": {"rent": "Izdavanje", "sale": "Prodaja", "daily": "Na dan"},
            "ru": {"rent": "Аренда", "sale": "Продажа", "daily": "Посуточно"},
            "en": {"rent": "Rent", "sale": "Sale", "daily": "Daily"}}[lang][f.deal]
    city = {"beograd": {"sr": "Beograd", "ru": "Белград", "en": "Belgrade"},
            "novi-sad": {"sr": "Novi Sad", "ru": "Нови-Сад", "en": "Novi Sad"}}[f.city][lang]
    parts = [f"{deal} · {city}"]
    if f.districts:
        parts.append(", ".join(f.districts[:3]) + ("…" if len(f.districts) > 3 else ""))
    if f.polygon:
        parts.append({"sr": "označena zona", "ru": "своя зона", "en": "custom area"}[lang])
    if f.price_min or f.price_max:
        a = f"{int(f.price_min)}" if f.price_min else ""
        b = f"{int(f.price_max)}" if f.price_max else ""
        parts.append(f"{a}–{b} €" if a and b else (f"≤ {b} €" if b else f"≥ {a} €"))
    if f.rooms:
        parts.append("/".join("4+" if r >= 4 else ("0.5" if r == 0.5 else f"{r:g}") for r in sorted(f.rooms)))
    return " · ".join(parts)
