"""cityexpert.rs — agency with a public search API (apartments only, ptId=1)."""
from __future__ import annotations

from datetime import datetime

from ..geo import normalize_district
from . import Http, log

CITY_ID = {"beograd": 1, "novi-sad": 2}
SLUG = {"beograd": "beograd", "novi-sad": "novi-sad"}
FURN = {1: "yes", 2: "semi", 3: "no"}
FLOOR = {"PR": 0, "VPR": 0, "NPR": 0, "SU": -1, "PSU": -1}


def photo_url(prop_id: int, name: str, size: str = "720x") -> str:
    return f"https://img.cityexpert.rs/properties/{size}/{prop_id // 1000 * 1000}/{prop_id}/slike/{name}"


def _rooms(s: str | None):
    if not s:
        return None
    if s.endswith("+"):
        return float(s[:-1])
    try:
        return float(s)
    except ValueError:
        return None


def _floor(s):
    if s is None:
        return None
    s = str(s)
    if s in FLOOR:
        return FLOOR[s]
    if s.isdigit():
        return int(s)
    if "_" in s and s.split("_")[0].isdigit():
        return None  # range bucket from search ("2_4"), exact comes from detail
    return None


def from_search(x: dict, city: str) -> dict:
    lat = lng = None
    if x.get("location"):
        try:
            lat, lng = (float(v) for v in x["location"].split(","))
        except ValueError:
            pass
    deal = "rent" if x.get("rentOrSale") == "r" else "sale"
    rooms = _rooms(x.get("structure"))
    names = {0.5: "Garsonjera", 1.0: "Jednosoban stan", 1.5: "Jednoiposoban stan", 2.0: "Dvosoban stan",
             2.5: "Dvoiposoban stan", 3.0: "Trosoban stan", 3.5: "Troiposoban stan", 4.0: "Četvorosoban stan"}
    street = x.get("street") or ""
    title = f"{names.get(rooms, 'Stan')}, {street}" if street else names.get(rooms, "Stan")
    pid = x["propId"]
    slug_deal = "izdavanje-nekretnina" if deal == "rent" else "prodaja-nekretnina"
    polys = x.get("polygons") or []
    district = normalize_district(x.get("municipality"), city)
    other = set(x.get("otherArray") or [])
    furn = set(x.get("furnishingArray") or [])
    return {
        "source": "cityexpert", "source_id": f"{pid}-{x.get('rentOrSale')}", "source_name": "CityExpert",
        "url": f"https://cityexpert.rs/{slug_deal}/{SLUG[city]}/{pid}/stan",
        "deal": deal, "city": city, "district": district,
        "area": polys[1] if len(polys) > 1 else None, "address": street or None,
        "lat": lat, "lng": lng, "geo_exact": lat is not None,
        "price": x.get("price"), "m2": x.get("size"), "rooms": rooms,
        "floor": _floor(x.get("floor")),
        "furnished": FURN.get(x.get("furnished")),
        "pets": bool(x.get("petsArray")) if deal == "rent" else None,
        "elevator": "bldgOptsElevator" in (x.get("bldgOptsArray") or []) or None,
        "terrace": bool(other & {"adpTerrace", "adpLoggia"}) or None,
        "ac": "furAircon" in furn or None,
        "parking": bool(x.get("parkingArray")) or None,
        "advertiser": "agency",
        "title": title, "description": None, "lang": "sr",
        "photos": [photo_url(pid, x["coverPhoto"])] if x.get("coverPhoto") else [],
        "posted_at": datetime.fromisoformat(x["firstPublished"].replace("Z", "+00:00")) if x.get("firstPublished") else None,
        "previous_price": x.get("oldPrice"),
        "needs_detail": True,
    }


def detail(http: Http, source_id: str) -> dict | None:
    pid, rs = source_id.split("-")
    r = http.get(f"https://cityexpert.rs/api/PropertyView/{pid}/{rs}")
    if r is None:
        return None
    if r.status_code in (404, 410):
        return {"gone": True}
    if r.status_code != 200:
        return None
    d = r.json()
    if d.get("hideProperty"):
        return {"gone": True}
    o = d.get("onsite") or {}
    pid_i = int(pid)
    out = {
        "photos": [photo_url(pid_i, f, "1280x") for f in (o.get("imageFiles") or [])][:40],
        "floor": _floor(d.get("floor")),
        "total_floors": int(o["basInfFloorTotal"]) if str(o.get("basInfFloorTotal") or "").isdigit() else None,
        "price": d.get("price"),
    }
    if d.get("mapLat"):
        out.update(lat=d["mapLat"], lng=d["mapLng"], geo_exact=True)
    return out


def crawl(http: Http, city: str, deal: str, max_pages: int, stop_after_known=None):
    if deal == "daily":
        return
    for page in range(1, max_pages + 1):
        r = http.post("https://cityexpert.rs/api/Search/", json={
            "ptId": [1], "cityId": CITY_ID[city], "rentOrSale": "r" if deal == "rent" else "s",
            "currentPage": page, "resultsPerPage": 60, "sort": "datedsc",
        })
        if r is None or r.status_code != 200:
            log.warning("cityexpert %s %s page %s -> %s", city, deal, page, r and r.status_code)
            break
        d = r.json()
        batch = [from_search(x, city) for x in d.get("result") or [] if x.get("ptId") == 1]
        yield from batch
        info = d.get("info") or {}
        if not info.get("hasNextPage"):
            break
        if stop_after_known and stop_after_known(batch):
            break
