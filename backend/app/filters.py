"""Search filters: one schema, two implementations (SQL for the feed, Python for notifications)."""
from __future__ import annotations

import re
from typing import Any

from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import and_, func, or_

from .geo import DISTRICTS, RU_NAMES, fold, point_in_polygon
from .models import Listing

BELOW_MARKET = -7.0  # % below district median


AMENITIES = ("elevator", "parking", "terrace", "ac", "pets")


_SIZE = re.compile(r"(?<![\d.,])(\d{2,3}(?:[.,]\d)?)\s*(?:(?:kv\b\.?\s*)?(?:m2|m²|m\b|metr\w*)|kvm\b|kv\b\.?|kvadrat\w*)")
SIZE_GAP = 2      # «75» also finds 73–77 m²


_EDGES = ".,;:!?()[]«»\"'·–—/"
# after one of these a bare number is a size («Врачар 75»); after a street it is a house («Kralja Milana 12»)
_PLACES = {w for d in DISTRICTS.values() for n in d for w in fold(n).split()} | set(
    "dorcol savamala dedinje senjak banovo brdo karaburma mirijevo zeleni venac konjarnik medakovic autokomanda skadarlija slavija "
    "vidikovac cerak zarkovo miljakovac bezanijska kosa lekino crveni krst sumice neimar terazije kosutnjak".split())


# «Новый Белград», «Нови-Београд» → «novi beograd», the way the listings write it
_NAMES = {fold(ru).replace("-", " "): fold(sr) for sr, ru in RU_NAMES.items()} | {
    n: n for t in DISTRICTS.values() for n in map(fold, t) if " " in n} | {
    "novyj beograd": "novi beograd", "novij beograd": "novi beograd", "novom beogradu": "novi beograd", "novom belgrade": "novi beograd",
    "new belgrade": "novi beograd", "staryj gorod": "stari grad", "belgrad na vode": "beograd na vodi", "beograd na vodi": "beograd na vodi"}
_CITY = {"beograd": {"beograd", "beogradu", "beograda", "belgrad", "belgrade", "belgrada"}, "novi-sad": {"novi sad", "novyj sad", "novom sadu"}}


def _names(words: list[str], city: str) -> list[str]:
    """Names of districts become one phrase; the name of the chosen city says nothing new and goes away."""
    out, i = [], 0
    while i < len(words):
        for n in (3, 2, 1):
            p = " ".join(words[i:i + n])
            if len(words) - i >= n and (p in _NAMES or p in _CITY[city]):
                if p in _NAMES:
                    out.append(_NAMES[p])
                i += n
                break
        else:
            out.append(words[i])
            i += 1
    return out


def parse_q(q: str, city: str = "beograd") -> tuple[list[str], list[float]]:
    """Search line → words for the text and sizes in m². «врачар 75 м²» → ["vracar"], [75.0]; a lone number is a size too."""
    t = re.sub(r"(?<=[^\W\d])[-‐‑–](?=[^\W\d])", " ", fold(q).strip())
    if re.fullmatch(r"\d{2,3}([.,]\d)?", t):
        return [], [float(t.replace(",", "."))]
    sizes = [float(x.replace(",", ".")) for x in _SIZE.findall(t)]
    words = _names([w for w in (x.strip(_EDGES) for x in _SIZE.sub(" ", t).split()) if w], city)
    nums = [w for w in words if re.fullmatch(r"\d{2,3}([.,]\d)?", w)]
    if len(nums) == 1 and not sizes and all(w in _PLACES or w in _KNOWN for w in words if w != nums[0]):
        words.remove(nums[0])
        sizes = [float(nums[0].replace(",", "."))]
    return words[:6], sizes


_KNOWN = set(_NAMES.values())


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
    zones: list[list[list[float]]] = Field(default_factory=list)   # more outlined places besides `polygon`; a flat in any of them fits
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

    @field_validator("zones")
    @classmethod
    def _zones(cls, v):
        return [p for p in (cls._poly(z) for z in v[:9]) if p]

    @model_validator(mode="after")
    def _first(self):
        if not self.polygon and self.zones:
            self.polygon, self.zones = self.zones[0], self.zones[1:]
        return self

    def bbox(self):
        if not self.polygon:
            return None
        xs = [p[0] for z in (self.polygon, *self.zones) for p in z]
        ys = [p[1] for z in (self.polygon, *self.zones) for p in z]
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
        words, sizes = parse_q(f.q, f.city)
        c += [L.search_text.contains(w, autoescape=True) for w in words]
        c += [L.m2.between(n - SIZE_GAP, n + SIZE_GAP) for n in sizes]
    return c


def polygon_ok(f: Filters, lat, lng) -> bool:
    if not f.polygon:
        return True
    if lat is None or lng is None:
        return False
    return any(point_in_polygon(lng, lat, z) for z in (f.polygon, *f.zones))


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
        words, sizes = parse_q(f.q, f.city)
        if any(w not in hay for w in words) or any(x.m2 is None or abs(x.m2 - n) > SIZE_GAP for n in sizes):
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
