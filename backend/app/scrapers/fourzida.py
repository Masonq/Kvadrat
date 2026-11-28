"""4zida.rs — public JSON API used by their own website."""
from __future__ import annotations

from datetime import datetime

from ..geo import normalize_district
from . import Http, log

API = "https://api.4zida.rs/v6"
CITY_PLACE = {"beograd": 2, "novi-sad": 600}
# (our deal, api "for", paymentTerms filter)
DEALS = [("rent", "rent", "month"), ("daily", "rent", "day"), ("sale", "sale", None)]
FURNISHED = {"yes": "yes", "furnished": "yes", "semi": "semi", "no": "no", "empty": "no"}


def _dt(s):
    try:
        return datetime.fromisoformat(s)
    except Exception:
        return None


def _district(names: list[str], city: str) -> tuple[str | None, str | None]:
    # placeNames: [naselje, opština, grad]
    area = names[0] if names else None
    muni = names[1] if len(names) >= 3 else None
    d = normalize_district(muni, city) or normalize_district(area, city)
    return d, area


def from_search(a: dict, city: str, deal: str) -> dict:
    names = a.get("placeNames") or []
    district, area = _district(names, city)
    img = ((a.get("image") or {}).get("search") or {}).get("380x0_fill_0_jpeg")
    rooms = a.get("roomCount")
    struct = (a.get("structureAbbreviation") or "").split(" ")[0]
    try:
        rooms = float(struct.replace(",", ".")) if struct and struct[0].isdigit() else (float(rooms) if rooms else None)
    except ValueError:
        rooms = None
    if (a.get("structureName") or "").lower().startswith("garsonjer"):
        rooms = 0.5
    return {
        "source": "4zida", "source_id": a["id"], "source_name": "4zida.rs",
        "url": "https://www.4zida.rs" + a.get("urlPath", ""),
        "deal": deal, "city": city, "district": district, "area": area,
        "address": a.get("safeAddress") or a.get("address"),
        "price": a.get("price"), "m2": a.get("m2"), "rooms": rooms,
        "floor": a.get("redactedFloor"), "total_floors": a.get("redactedTotalFloors"),
        "furnished": FURNISHED.get(a.get("furnished") or ""),
        "pets": a.get("petsAllowed"), "elevator": bool(a.get("elevator")) if a.get("elevator") is not None else None,
        "heating": a.get("heatingType"), "deposit": a.get("deposit"),
        "advertiser": "agency" if a.get("agencyUrl") or a.get("agencyUrlPath") else None,
        "title": a.get("detailedTitle") or a.get("title"),
        "description": a.get("description100"), "lang": "sr",
        "photos": [img] if img else [], "photo_count": a.get("imageCount") or 0,
        "posted_at": _dt(a.get("createdAt")),
        "previous_price": a.get("previousPrice"),
        "needs_detail": True,
    }


def detail(http: Http, source_id: str) -> dict | None:
    r = http.get(f"{API}/eds/{source_id}")
    if r is None:
        return None
    if r.status_code in (404, 410):
        return {"gone": True}
    if r.status_code != 200:
        return None
    d = r.json()
    if d.get("status") and d["status"] != "active":
        return {"gone": True}
    loc = d.get("location") or {}
    photos = []
    for im in d.get("images") or []:
        ad = im.get("adDetails") or {}
        u = ad.get("1920x1080_fit_0_jpeg") or ad.get("730x396_fill_0_jpeg")
        if u:
            photos.append(u)
    out = {
        "description": d.get("desc"),
        "photos": photos,
        "lat": loc.get("latitude"), "lng": loc.get("longitude"), "geo_exact": bool(loc.get("latitude")),
        "advertiser": "owner" if d.get("advertiserType") == 4 else ("agency" if d.get("advertiserType") == 1 else None),
        "terrace": bool(d.get("terrace") or d.get("loggia")) if (d.get("terrace") is not None or d.get("loggia") is not None) else None,
        "ac": d.get("airConditioning"),
        "parking": bool(d.get("garage") or d.get("parkingIn") or d.get("yardParkingSpace")),
        "pets": d.get("petsAllowed"),
        "deposit": d.get("deposit"),
        "price": d.get("price"),
    }
    if d.get("groundFloor"):
        out["floor"] = 0
    return out


def crawl(http: Http, city: str, deal: str, max_pages: int, stop_after_known=None):
    """Yield normalized listings, newest first. stop_after_known(batch) -> bool to stop early."""
    _, api_for, term = next(x for x in DEALS if x[0] == deal)
    for page in range(1, max_pages + 1):
        url = f"{API}/search/apartments?for={api_for}&page={page}&placeIds[]={CITY_PLACE[city]}&sort=createdAtDesc"
        if term:
            url += f"&paymentTerms[]={term}"
        r = http.get(url)
        if r is None or r.status_code != 200:
            log.warning("4zida %s %s page %s -> %s", city, deal, page, r and r.status_code)
            break
        ads = (r.json() or {}).get("ads") or []
        if not ads:
            break
        batch = []
        for a in ads:
            if a.get("type") not in (None, "apartment") or a.get("category") not in (None, "flat", "apartment"):
                continue
            if deal != "daily" and a.get("paymentTerm") == "day":
                continue
            batch.append(from_search(a, city, deal))
        yield from batch
        if stop_after_known and stop_after_known(batch):
            break
