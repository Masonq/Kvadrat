"""Districts of Belgrade and Novi Sad, text matching and geometry helpers."""
from __future__ import annotations

import hashlib
import re

_CYR = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "ђ": "dj", "е": "e", "ё": "e", "ж": "z",
    "з": "z", "и": "i", "й": "j", "ј": "j", "к": "k", "л": "l", "љ": "lj", "м": "m", "н": "n",
    "њ": "nj", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "ћ": "c", "у": "u", "ф": "f",
    "х": "h", "ц": "c", "ч": "c", "џ": "dz", "ш": "s", "щ": "sc", "ъ": "", "ы": "y", "ь": "",
    "э": "e", "ю": "ju", "я": "ja",
}
_LAT = {"č": "c", "ć": "c", "š": "s", "ž": "z", "đ": "dj", "dž": "dz"}


def fold(text: str) -> str:
    """Lowercase, Cyrillic → Latin, strip Serbian diacritics. Used for all matching."""
    t = (text or "").lower()
    t = "".join(_CYR.get(ch, ch) for ch in t)
    for a, b in _LAT.items():
        t = t.replace(a, b)
    return t


# district -> (lat, lng, aliases...) ; aliases are matched after fold()
BEOGRAD: dict[str, tuple[float, float, list[str]]] = {
    "Stari grad": (44.8195, 20.4590, ["stari grad", "staryj gorod", "dorcol", "dorchol", "skadarlij", "kosancic",
                                       "zeleni venac", "studentski trg", "knez mihailov", "kalemegdan", "obilicev venac",
                                       "kopitareva", "terazije"]),
    "Vračar": (44.7980, 20.4780, ["vracar", "vrachar", "neimar", "crveni krst", "kalenic", "slavij", "hram svetog save",
                                  "cubura", "krunsk"]),
    "Savski venac": (44.7930, 20.4500, ["savski venac", "senjak", "dedinj", "beograd na vodi", "belgrad na vode",
                                         "belgrade waterfront", " bw ", "topcider", "sarajevska", "mostar", "autokomand"]),
    "Palilula": (44.8170, 20.4900, ["palilul", "karaburm", "tasmajdan", "bogoslovij", "hadzipopovac", "kotez", "borc",
                                     "krnjac", "visnjicka banja", "profesorska kolonij", "hala pionir", "ovca"]),
    "Zvezdara": (44.7960, 20.5130, ["zvezdar", "mirijev", "djeram", "cvetkova pijac", "bulbulder", "mali mokri lug",
                                     "veliki mokri lug", "konjarnik", "vukov spomenik", " lion ", "zeleno brdo",
                                     "uciteljsko naselj"]),
    "Voždovac": (44.7720, 20.4840, ["vozdovac", "banjic", "jajinc", "brace jerkovic", "medakovic", "dusanovac",
                                     "trosarin", "ripanj", "kumodraz", "stepa stepanovic", "voždovac"]),
    "Čukarica": (44.7710, 20.4150, ["cukaric", "chukaric", "banovo brdo", "zarkov", "cerak", "julino brdo",
                                     "kosutnjak", "ada ciganlij", "umk", "sremcic", "zeleznik", "filmski grad"]),
    "Rakovica": (44.7450, 20.4430, ["rakovic", "vidikovac", "kanarevo brdo", "labudovo brdo", "miljakovac",
                                     "petlovo brdo", "resnik", "kijev"]),
    "Novi Beograd": (44.8090, 20.4100, ["novi beograd", "novyj belgrad", "novom beogradu", "novyj belgrade", " blok ",
                                         "bezanijsk", "ledin", "belvil", "belville", "west 65", "arena", "sava centar",
                                         "fontan", "paviljon", "tosin bunar", "usce", "airport city", "novi bg",
                                         " nbg "]),
    "Zemun": (44.8460, 20.4010, ["zemun", "galenik", "batajnic", "altin", "gornji grad", "kalvarij", "ugrinovack",
                                 "plavi horizont", "nova galenika", "zemun polje", "meandri", "gardos"]),
    "Surčin": (44.7930, 20.2800, ["surcin", "jakovo", "becmen", "dobanovc"]),
    "Grocka": (44.6700, 20.7170, ["grock", "vinca", "kaludjeric", "lestan", "bolec"]),
    "Obrenovac": (44.6550, 20.2000, ["obrenovac"]),
    "Lazarevac": (44.3800, 20.2570, ["lazarevac"]),
    "Mladenovac": (44.4400, 20.6950, ["mladenovac"]),
    "Barajevo": (44.5800, 20.4150, ["barajev"]),
    "Sopot": (44.5200, 20.5750, ["sopot"]),
}

NOVI_SAD: dict[str, tuple[float, float, list[str]]] = {
    "Centar": (45.2550, 19.8450, ["centar", " centr", "zmaj jovin", "dunavsk", "spens", "trg slobode"]),
    "Stari grad": (45.2580, 19.8500, ["stari grad", "staryj gorod"]),
    "Liman": (45.2440, 19.8400, ["liman"]),
    "Grbavica": (45.2490, 19.8300, ["grbavic"]),
    "Novo naselje": (45.2550, 19.7980, ["novo naselj", "bistric"]),
    "Detelinara": (45.2650, 19.8150, ["detelinar"]),
    "Telep": (45.2380, 19.8000, ["telep"]),
    "Adice": (45.2350, 19.7850, ["adice", "adic"]),
    "Podbara": (45.2620, 19.8580, ["podbar"]),
    "Salajka": (45.2670, 19.8420, ["salajk"]),
    "Rotkvarija": (45.2620, 19.8350, ["rotkvarij"]),
    "Sajmište": (45.2480, 19.8150, ["sajmist"]),
    "Satelit": (45.2450, 19.8050, ["satelit"]),
    "Klisa": (45.2800, 19.8350, ["klisa"]),
    "Petrovaradin": (45.2500, 19.8700, ["petrovaradin"]),
    "Sremska Kamenica": (45.2250, 19.8400, ["sremska kamenic", "kamenic"]),
    "Veternik": (45.2550, 19.7550, ["veternik"]),
    "Futog": (45.2400, 19.7150, ["futog"]),
    "Avijatičarsko naselje": (45.2700, 19.8000, ["avijaticarsko"]),
    "Banatić": (45.2700, 19.8250, ["banatic"]),
}

DISTRICTS = {"beograd": BEOGRAD, "novi-sad": NOVI_SAD}

CITY_ALIASES = {
    "beograd": ["beograd", "belgrad", "belgrade", "bgd", " bg "],
    "novi-sad": ["novi sad", "novom sadu", "novi-sad", "novisad", "novyj sad", "novom sade", "novi sadu"],
}

CITY_CENTER = {"beograd": (44.8125, 20.4612), "novi-sad": (45.2551, 19.8452)}

_MUNI_FIX = {fold(k): k for d in DISTRICTS.values() for k in d}


def normalize_district(name: str | None, city: str) -> str | None:
    """Map a site's municipality/neighbourhood title to our district name."""
    if not name:
        return None
    f = fold(name).replace(" opstina", "").replace("opstina ", "").strip()
    table = DISTRICTS.get(city, {})
    for k in table:
        if fold(k) == f:
            return k
    return match_district(name, city)


def match_district(text: str, city: str | None) -> str | None:
    t = " " + re.sub(r"[^a-z0-9]+", " ", fold(text)) + " "
    cities = [city] if city else list(DISTRICTS)
    best = None
    for c in cities:
        for name, (_, _, aliases) in DISTRICTS[c].items():
            for a in aliases:
                if a in t:
                    pos = t.index(a)
                    if best is None or pos < best[0]:
                        best = (pos, name, c)
    return best[1] if best else None


def match_city(text: str) -> str | None:
    t = " " + re.sub(r"[^a-z0-9]+", " ", fold(text)) + " "
    hits = []
    for c, aliases in CITY_ALIASES.items():
        for a in aliases:
            if a in t:
                hits.append((t.index(a), c))
    if hits:
        return min(hits)[1]
    if match_district(text, "novi-sad") and not match_district(text, "beograd"):
        # neighbourhood names unique to Novi Sad
        d = match_district(text, "novi-sad")
        if d in {"Liman", "Grbavica", "Detelinara", "Telep", "Adice", "Podbara", "Salajka", "Rotkvarija",
                 "Petrovaradin", "Sremska Kamenica", "Veternik", "Futog", "Klisa", "Satelit"}:
            return "novi-sad"
    return None


def district_point(city: str, district: str | None, seed: str) -> tuple[float, float]:
    """Approximate point: district centroid plus a small deterministic jitter (~300 m)."""
    lat, lng = CITY_CENTER[city]
    if district and district in DISTRICTS.get(city, {}):
        lat, lng = DISTRICTS[city][district][:2]
    h = hashlib.md5(seed.encode()).digest()
    return lat + (h[0] - 128) / 128 * 0.0035, lng + (h[1] - 128) / 128 * 0.0045


def point_in_polygon(lng: float, lat: float, poly: list[list[float]]) -> bool:
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > lat) != (yj > lat) and lng < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def haversine_m(lat1, lng1, lat2, lng2) -> float:
    from math import asin, cos, radians, sin, sqrt
    dlat, dlng = radians(lat2 - lat1), radians(lng2 - lng1)
    a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlng / 2) ** 2
    return 2 * 6371000 * asin(sqrt(a))


# how the interface writes the names in Russian (the same list as in frontend/src/lib.ts)
RU_NAMES: dict[str, str] = {
    "Stari grad": "Стари-Град", "Vračar": "Врачар", "Savski venac": "Савски-Венац", "Palilula": "Палилула",
    "Zvezdara": "Звездара", "Voždovac": "Вождовац", "Čukarica": "Чукарица", "Rakovica": "Раковица",
    "Novi Beograd": "Новый Белград", "Zemun": "Земун", "Surčin": "Сурчин", "Grocka": "Гроцка",
    "Obrenovac": "Обреновац", "Lazarevac": "Лазаревац", "Mladenovac": "Младеновац", "Barajevo": "Бараево",
    "Sopot": "Сопот", "Dorćol": "Дорчол", "Savamala": "Савамала", "Centar": "Центр",
    "Liman": "Лиман", "Grbavica": "Грбавица", "Novo naselje": "Ново-Населье", "Detelinara": "Детелинара",
    "Telep": "Телеп", "Adice": "Адице", "Podbara": "Подбара", "Salajka": "Салайка",
    "Rotkvarija": "Ротквария", "Sajmište": "Саймиште", "Satelit": "Сателит", "Klisa": "Клиса",
    "Petrovaradin": "Петроварадин", "Sremska Kamenica": "Сремска-Каменица", "Veternik": "Ветерник", "Futog": "Футог",
    "Avijatičarsko naselje": "Авиятичарско-Населье", "Banatić": "Банатич",
}
