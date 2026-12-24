"""Rule-based extraction of apartment facts from free text (Telegram posts).

AI parsing (ai.py) runs on top of this when a key is configured; this parser is the
fallback and also a sanity check for AI output.
"""
from __future__ import annotations

import re

from .geo import fold, match_city, match_district

NUM = r"(\d{1,3}(?:[ .,]\d{3})+|\d+(?:[.,]\d+)?)"


def _num(s: str) -> float:
    s = s.strip()
    if re.fullmatch(r"\d{1,3}(?:[ .,]\d{3})+", s):
        return float(re.sub(r"[ .,]", "", s))
    return float(s.replace(",", "."))


REQUEST_WORDS = [
    "iscu ", "iscem ", "isu kvartir", "snimu", "snimem", "trazim stan", "trazim", "looking for", "we are looking",
    "ищу", "сниму", "ищем", "нужна квартира", "нужен", "rent wanted", "potreban stan",
]
SERVICE_WORDS = ["perevozk", "pereezd", "uborka", "ремонт", "vnz", "boravak", "vnz", "rezidenc", "taxi", "transfer"]

DAILY = ["posutocn", "posutochn", "na sutk", "sutki", "sutok", "noc ", "nocenj", "per night", "/night", "dnevn",
         "na dan", "po danu", "kratkosroc", "short term", "short-term", "za noc", "€/noc", "eur/noc", "na den", "1 den"]
SALE = ["prodaj", "prodam", "prodaje", "prodaju", "for sale", "kupit", "kupovin", "prodazh", "prodaza", "prodaem"]
RENT = ["arend", "izdaj", "izdavanj", "izdaje", "for rent", "sdam", "sdaet", "sdaju", "sdaetsja", "najam",
        "zakup", "rent ", "/mes", "mesec", "mesjac", "per month", "month"]
AGENCY = ["agencij", "agentstv", "agency", "komissi", "provizij", "provizi", "kommission", "commission", "rieltor",
          "realtor", "agent "]
OWNER = ["bez provizij", "bez komissi", "bez agent", "vlasnik", "sobstvennik", "ot sobstvennik", "owner", "no commission",
         "без комиссии", "bez posrednik"]

ROOM_WORDS = [
    (0.5, ["garsonjer", "garsonier", "garsonjer", "studio", "studij", "studia", "garsonjera"]),
    (1.0, ["jednosoban", "odnokomnatn", "odnushk", "1-komnat", "1 komnat", "1-room", "one bedroom studio"]),
    (1.5, ["jednoiposoban", "1.5-soban", "1,5-soban", "jednoipo"]),
    (2.0, ["dvosoban", "dvuhkomnatn", "dvuhkomn", "dvushk", "2-komnat", "2 komnat", "1 bedroom", "1-bedroom",
           "one bedroom", "1 spaln", "odna spaln", "1 spavac", "jedna spavac"]),
    (2.5, ["dvoiposoban", "2.5-soban", "2,5-soban"]),
    (3.0, ["trosoban", "trehkomnatn", "trehkomn", "treshk", "3-komnat", "3 komnat", "2 bedroom", "2-bedroom",
           "two bedroom", "2 spaln", "dve spaln", "2 spavac", "dve spavac"]),
    (3.5, ["troiposoban", "3.5-soban"]),
    (4.0, ["cetvorosoban", "cetvorosob", "chetyrehkomnatn", "4-komnat", "4 komnat", "3 bedroom", "3-bedroom",
           "3 spaln", "tri spaln", "petosoban", "5-komnat"]),
]


def parse_text(text: str, default_city: str | None = None, default_deal: str | None = None) -> dict:
    raw = text or ""
    f = " " + re.sub(r"\s+", " ", re.sub(r"(?<=m)2(?=\s|$)", "²", fold(raw))) + " "
    out: dict = {}

    out["is_request"] = any(w in f or w in raw.lower() for w in REQUEST_WORDS) and not any(
        w in f for w in ["izdaj", "sdaju", "sdam", "prodaj", "for rent", "for sale"])

    # deal
    if any(w in f for w in DAILY):
        deal = "daily"
    elif any(w in f for w in SALE):
        deal = "sale"
    elif any(w in f for w in RENT):
        deal = "rent"
    else:
        deal = default_deal
    out["deal"] = deal

    # price: number next to €/eur/evro/euro
    prices = []
    for m in re.finditer(NUM + r"\s*(?:€|eur\b|euro|evr|e\b|evra)", f):
        prices.append(_num(m.group(1)))
    for m in re.finditer(r"(?:€|eur|euro|cena|cijena|price|cena:|stoimost|tsena|cena)\s*:?\s*" + NUM, f):
        prices.append(_num(m.group(1)))
    prices = [p for p in prices if p >= 10]
    if prices:
        if deal == "sale":
            out["price"] = max(prices)
        else:
            plausible = [p for p in prices if (15 <= p <= 1000 if deal == "daily" else 100 <= p <= 15000)]
            out["price"] = plausible[0] if plausible else prices[0]
            if deal != "daily":
                from .tgtext import rent_price      # knows a parking place and a deposit from the rent
                out["price"] = rent_price(raw) or out["price"]
        if deal != "daily" and out["price"] and out["price"] < 100:
            # "70€ за ночь" without daily keyword
            out["deal"] = "daily"

    m = re.search(NUM + r"\s*(?:m2|m²|kv\.?\s*m|kvm|kvart|kv\b|metara|sq\.?\s*m|sqm|kvartn)", f)
    if not m:
        # "45м + 40м терраса", "площадь 45 м": bare metres, but not distances ("500 м до метро")
        m = re.search(r"(?:ploscad\w*\s*:?\s*)?\b(\d{2,3})\s*m\b(?!\s*(?:do|ot|od|from|to|peske|pesk|hod))", f)
    if m:
        v = _num(m.group(1))
        if 12 <= v <= 600:
            out["m2"] = v

    # rooms
    for val, words in ROOM_WORDS:
        if any(w in f for w in words):
            out["rooms"] = val
    m = re.search(r"\b([1-5](?:[.,]5)?)\s*[.,]?0?\s*(?:-?\s*soban|-?\s*sobn|\s*soba|\s*sobe|\s*komn|-?k\b|\s*rooms?)", f)
    if m and "rooms" not in out:
        out["rooms"] = float(m.group(1).replace(",", "."))
    if "rooms" not in out:
        m = re.search(r"\b([1-5][.,][05])\s*stan", f)
        if m:
            out["rooms"] = float(m.group(1).replace(",", "."))

    # floor "3/5", "3 sprat", "этаж 3 из 5"
    m = re.search(r"\b(\d{1,2})\s*(?:-?j\s*)?(?:etaz\w*|sprat\w*|floor)?\s*(?:iz|od|of|/)\s*(\d{1,2})\b", f)
    if m and int(m.group(1)) <= int(m.group(2)) <= 40:
        out["floor"], out["total_floors"] = int(m.group(1)), int(m.group(2))
    else:
        m = re.search(r"(?:sprat|etaz|floor)\s*:?\s*(\d{1,2})", f) or re.search(r"(\d{1,2})\s*\.?\s*(?:sprat|etaz|floor)", f)
        if m:
            out["floor"] = int(m.group(1))
    if "prizemlj" in f or "ground floor" in f or "pervyj etaz" in f:
        out["floor"] = 0

    if "namesten" in f or "furnished" in f or "s mebelj" in f or "meblirov" in f or "mebel" in f:
        out["furnished"] = "no" if ("nenamesten" in f or "unfurnished" in f or "bez mebel" in f) else "yes"
    if "polunamesten" in f:
        out["furnished"] = "semi"
    if "lift" in f:
        out["elevator"] = "bez lift" not in f and "nema lift" not in f
    if any(w in f for w in ["ljubimc", "zivotinj", "pets ok", "pet friendly", "pet-friendly", "s zhivotn", "s zivotn",
                             "mozno s zivotn", "kucni ljub"]):
        out["pets"] = not any(w in f for w in ["bez zivotinj", "bez ljubimac", "no pets", "bez zhivotn", "nelzja s zivotn"])
    if any(w in f for w in ["parking", "garaz", "parkovk"]):
        out["parking"] = True
    if any(w in f for w in ["terasa", "terras", "balkon", "lodj", "terrace", "balcony"]):
        out["terrace"] = True
    if any(w in f for w in ["klima", "kondicioner", "air condition", " ac "]):
        out["ac"] = True

    if any(w in f for w in OWNER) or "без комиссии" in raw.lower():
        out["advertiser"] = "owner"
    elif any(w in f for w in AGENCY):
        out["advertiser"] = "agency"

    m = re.search(r"(?:depozit|zalog|deposit)\D{0,12}" + NUM, f)
    if m:
        out["deposit"] = _num(m.group(1))

    city = match_city(raw) or default_city
    out["city"] = city
    out["district"] = match_district(raw, city) if city else None

    low = raw.lower()
    if re.search(r"[а-я]", low):
        lang = "sr" if re.search(r"[ђћџљњј]", low) else "ru"
    elif re.search(r"\b(apartment|flat|bedroom|for rent|for sale)\b", low):
        lang = "en"
    else:
        lang = "sr"
    out["lang"] = lang
    return out


def make_title(d: dict, lang: str = "sr") -> str:
    rooms = d.get("rooms")
    names = {
        "sr": {0.5: "Garsonjera", 1.0: "Jednosoban stan", 1.5: "Jednoiposoban stan", 2.0: "Dvosoban stan",
               2.5: "Dvoiposoban stan", 3.0: "Trosoban stan", 3.5: "Troiposoban stan", 4.0: "Četvorosoban stan"},
    }
    t = names["sr"].get(rooms, "Stan") if rooms else "Stan"
    parts = [t]
    if d.get("m2"):
        parts.append(f"{int(d['m2'])} m²")
    if d.get("district"):
        parts.append(d["district"])
    return ", ".join(parts)
