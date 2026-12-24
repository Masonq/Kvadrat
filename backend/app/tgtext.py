"""Texts from Telegram channels and sites: a readable description, the real price, contacts and the exact point.

The original text stays in the database; `tidy` runs when a page is shown, so better rules apply to old listings at once.
"""
from __future__ import annotations

import re
from urllib.parse import parse_qs, unquote, urlsplit

from .geo import fold, match_district
from .textparse import NUM, _num

# ----------------------------------------------------------------- price

# money that is not the rent
OTHER_MONEY = re.compile(r"park|garaz|depozit|deposit|zalog|kauci|komunal|infosta|provizi|komissi|agentsk|struj|elektr|internet|uborк|ciscen|rezij|rashod|troskov|racun|scet|voda\b|otoplen|grejanj")
RENT_WORDS = re.compile(r"stoimost|arend|cena|cijen|kirij|rent\b|price|/ ?mes|v mes|mesjac|mesec|month|zakup")
MONEY = re.compile(r"(?:€|\beur\b|\beuro\b|\bevro\b)\s*" + NUM + r"|" + NUM + r"\s*(?:€|eur\b|euro\b|evro\b|evra\b)")


def no_area(f: str) -> str:
    """«50м2 700 евро» is 50 square metres and 700, never 2700."""
    return re.sub(r"(?<=[mм])2(?=\s|$)", "²", f)


def lines_of(text: str) -> list[str]:
    """Telegram breaks a line around every bold word and emoji: «Цена:» and «850 €» belong together."""
    out: list[str] = []
    for ln in (text or "").replace("\u200b", "").replace("\xa0", " ").split("\n"):
        ln = re.sub(r"\s+", " ", ln).strip()
        if ln:
            out.append(ln)
    return out


def rent_price(text: str) -> float | None:
    """The monthly rent named in the text, or None when it is not clear."""
    best: tuple[int, int, float] | None = None
    prev = ""
    for i, ln in enumerate(lines_of(text)):
        f = no_area(fold(ln))
        ctx = fold(prev) + " " + f if prev.endswith(":") or len(prev) < 14 else f
        for m in MONEY.finditer(f):
            v = _num(m.group(1) or m.group(2))
            if not 100 <= v <= 15000:
                continue
            # the words between the previous sum and this one say what this sum is for
            before = f[:m.start()]
            cut = max(before.rfind("€"), before.rfind(";"), before.rfind(". "))
            near = before[cut + 1:] or (ctx[:-len(f)] if ctx != f else "")
            own = near + " " + f[m.end():m.end() + 14]
            score = 0
            if RENT_WORDS.search(own):
                score += 3
            elif RENT_WORDS.search(ctx):
                score += 1
            if OTHER_MONEY.search(near) or re.search(r"^\s*(?:za|na)?\s*(?:park|garaz|depozit|zalog|komunal)", f[m.end():]):
                score -= 4
            if best is None or score > best[0]:
                best = (score, -i, v)
        prev = ln
    return best[2] if best and best[0] >= 0 else None


# ----------------------------------------------------------------- contacts

PHONE = re.compile(r"(?<![\d/])(?:\+|00)?(?:381[\s\-()/]*)?0?6\d(?:[\s\-()/]*\d){6,7}(?!\d)")
USER = re.compile(r"(?:@|(?:https?://)?t\.me/)([A-Za-z][A-Za-z0-9_]{4,31})\b(?!/)")


def contacts(text: str) -> dict:
    out: dict = {}
    m = PHONE.search(text or "")
    if m:
        d = re.sub(r"\D", "", m.group())
        d = re.sub(r"^(?:00)?(?:381)?0*", "", d)
        if 8 <= len(d) <= 9:
            out["phone"] = f"+381 {d[:2]} {d[2:5]} {d[5:]}"
    # an address of a mail is not a Telegram name
    for m in USER.finditer(re.sub(r"\S+@\S+\.\w+", " ", text or "")):
        if m.group(1).lower() not in ("share", "joinchat", "gmail") and not m.group(1).lower().endswith("bot"):
            out["telegram"] = m.group(1)
            break
    return out


# ----------------------------------------------------------------- description

EMOJI = re.compile("[\U0001F000-\U0001FAFF\U00002600-\U000027BF\U00002B00-\U00002BFF\U00002300-\U000023FF\U00002190-\U000021FF\U0000FE00-\U0000FE0F\U0000200D\U000020E3\U000E0020-\U000E007F]+")
BULLET = re.compile(r"^\s*(?:[•·▪▫◦●○*–—\-]|\d{1,2}[.)])\s+")
URLS = re.compile(r"(?:https?://|www\.)\S+|\bmaps\.app\.goo\.gl/\S+")
CTA = re.compile(r"(?i)свяжитесь|связаться|запис[а-я]* на просмотр|дополнительные вопросы|^контакт|контакты|пишите|звоните|написать в|whats ?app|viber|для подробной информации|kontakt|pozovite|javite se|contact|call us|"
                 r"подписывайтесь|наш канал|другие объявления|больше (?:квартир|вариантов)|agencijski broj|šifra oglasa|sifra oglasa|registar posrednika")
# facts that the page already shows as numbers and chips
SHOWN = re.compile(r"(?i)^(?:площадь(?: квартиры)?|комнат[ыа]?|кол-во комнат|спальн[яи]|этаж(?:ность)?|отопление|стоимость(?: аренды)?|аренда|цена|депозит|залог|depozit|deposit|локация|адрес|место|район|город|"
                   r"kvadratura|površina|povrsina|sprat|grejanje|cena|lokacija|adresa|area|floor|heating|price|rent|location)\s*:")
LABEL = re.compile(r"(?i)^(?:дополнительная информация|о квартире|локация|адрес|местоположение|location|lokacija|аренда|сда[её]тся|продажа|продаётся|прода[её]тся|цена|стоимость|контакты?|условия(?: аренды)?|информация)\s*:?$")
PLACE = re.compile(r"(?i)^(?:белград|београд|beograd|belgrade)\s*[/,|\-]\s*[\w \-ёЁčćšžđČĆŠŽĐ]{3,30}$")


def _case(s: str) -> str:
    """No shouting: a line in capitals becomes a normal sentence."""
    letters = [c for c in s if c.isalpha()]
    if len(letters) > 8 and sum(c.isupper() for c in letters) / len(letters) > 0.7:
        s = s.lower()
        s = re.sub(r"(^|[.!?|]\s+)(\w)", lambda m: m.group(1) + m.group(2).upper(), s)
        s = re.sub(r"\b(белград|врачар|дорчол|земун|звездар|вождовац|палилул|чукариц|раковиц|savsk|beograd|vračar)", lambda m: m.group(1).capitalize(), s)
    return s


def tidy(text: str | None, shown: bool = True) -> str:
    """Lines for people: «• » starts a list item, an empty line starts a new paragraph.
    shown=False keeps the lines about size, floor and price (for listings where these facts are not known)."""
    out: list[tuple[str, bool]] = []
    mark = join = False
    for ln in lines_of(text or ""):
        ln = URLS.sub(" ", ln.replace("**", "").replace("__", "").replace("`", ""))
        ln = re.sub(r"(?<!\w)#[\w\-]+", " ", ln)
        bare = EMOJI.sub(" ", ln)
        if not re.search(r"\w", bare):
            mark = mark or bool(EMOJI.search(ln))       # an emoji alone on a line stands for a bullet of the next line
            continue
        bullet = bool(BULLET.match(bare)) or bool(EMOJI.match(ln))
        s = BULLET.sub("", bare).strip()
        s = re.sub(r"\s+([,.;:!?])", r"\1", re.sub(r"\s{2,}", " ", s)).strip(" |,;•·–—-")
        s = re.sub(r"!{2,}", "!", s)
        s = re.sub(r"(?<=\d)\s?[мm][2²](?!\w)", " м²", s)
        s = re.sub(r"(?<=\d)(?=комнатн)", "-", s)
        s = re.sub(r"(?<!\w)(?:внж|вНЖ)(?!\w)", "ВНЖ", s)
        s = re.sub(r"(?i):\s*(?:да|есть|yes|da)$", "", s)
        was, mark = mark, False
        if shown and len(s) < 60 and (re.fullmatch(r"(?i)(?:этаж\s*)?\d{1,2}(?:-?[йи]|\.)?\s*(?:этаж)?(?:\s*(?:из|/)\s*\d{1,2})?|\d{2,3} м²", s) or ("м²" in s and MONEY.search(no_area(fold(s))))):
            continue
        if shown and len(s) < 34 and (re.fullmatch(r"(?i)(?:€|eur)?\s?[\d .,]{3,7}\s?(?:€|eur|евро|euro)?\s?(?:/\s?(?:мес|месяц|mes|mesec|month)\.?|в месяц)?(?:\s?\+\s?депозит)?", s)
                                      or (len(s.split()) <= 2 and not re.search(r"\d", s) and match_district(s, "beograd"))):
            continue
        if re.match(r"(?:/ ?)?(?:месяц|мес\b|mesec)", s):       # the tail of a torn price line
            continue
        if len(s) < 3 and not s.isdigit() or CTA.search(s) or PHONE.search(s) or re.search(r"(?<!\w)@\w{4,}|\S+@\S+\.\w+", s):
            continue
        if LABEL.match(s) or PLACE.match(s) or (shown and SHOWN.match(s)):
            join = False
            continue
        s = _case(s)
        if out and (join or (s[0].islower() and not bullet and not was and not out[-1][1]) or s[0] in ",.)("):
            out[-1] = (out[-1][0] + ("" if s[0] in ",.)" else " ") + s, out[-1][1])      # torn by bold text
        else:
            out.append((s, bullet or was))
        join = bool(re.search(r"(?:\b(?:и|в|на|с|до|от|за|из|у|для|i|u|na|sa|od|do|za))$", out[-1][0]))
    # three short lines in a row without a full stop are a list, whatever the author used
    i = 0
    while i < len(out):
        j = i
        while j < len(out) and not out[j][1] and len(out[j][0]) < 70 and out[j][0][-1] not in ".!?:" and j > 0:
            j += 1
        if j - i >= 3:
            out[i:j] = [(t, True) for t, _ in out[i:j]]
        i = max(j, i + 1)
    if out:
        out[0] = (out[0][0], False)       # the first line introduces the flat
    seen, lines, items = set(), [], False
    n = sum(1 for _, b in out if b)
    for s, b in out:
        k = fold(s)
        if k in seen:
            continue
        seen.add(k)
        head = s.endswith(":") and len(s) < 60
        b = b and n > 1 and not head and len(s) < 160
        if lines and (not b or not items):
            lines.append("")
        lines.append(("• " if b else "") + s[0].upper() + s[1:])
        items = b or head
    # a heading with nothing under it
    res = [x for i, x in enumerate(lines) if not (x.endswith(":") and len(x) < 60 and not x.startswith("• ") and not next((y for y in lines[i + 1:] if y), "").startswith("• "))]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(res)).strip()


# ----------------------------------------------------------------- the point behind a Google Maps link

LINK = re.compile(r"https?://(?:maps\.app\.goo\.gl|goo\.gl/maps|g\.co/kgs|share\.google|(?:www\.|maps\.)?google\.[a-z.]{2,6}/maps)/?[^\s)]*")
HOSTS = {"maps.app.goo.gl", "goo.gl", "g.co", "share.google"}


def point_in_url(u: str) -> tuple[float, float] | None:
    u = unquote(u)
    for rx in (r"!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)", r"/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)", r"[?&/](?:q|ll|query|destination|search)[=/](-?\d{1,2}\.\d+),\+?\s?(-?\d{1,3}\.\d+)"):
        m = re.search(rx, u)
        if m:
            return float(m.group(1)), float(m.group(2))
    return None


def address_in_url(u: str) -> str | None:
    s = urlsplit(u)
    q = (parse_qs(s.query).get("q") or [None])[0]
    if not q:
        m = re.search(r"/maps/place/([^/@]+)", s.path)
        q = unquote(m.group(1)).replace("+", " ") if m else None
    q = re.sub(r"\s+", " ", NOISE.sub(" ", re.sub(r"\b1\d{4,5}\b|\b[Сс]рбија\b", " ", q or ""))).strip(" ,.")
    q = re.sub(r"(?:\s*,)+", ",", q).strip(" ,")
    # «Maxi Parket, Јужни булевар 122»: the part with the house number is the address
    parts = [p.strip() for p in q.split(",") if p.strip()]
    q = next((p for p in reversed(parts) if re.search(r"[^\W\d]{3}.*\d", p)), parts[0] if parts else "")
    return q if re.search(r"[^\W\d]{4}", q) else None


def resolve(client, text: str) -> tuple[tuple[float, float] | None, str | None]:
    """(point, address) from the first map link of the text. Only the short-link hosts of Google are ever asked."""
    m = LINK.search(text or "")
    if not m:
        return None, None
    u = m.group().rstrip(".,;")
    for _ in range(3):
        p = point_in_url(u)
        s = urlsplit(u)
        if p or s.hostname not in HOSTS or s.scheme != "https":
            return p, None if p else address_in_url(u)
        r = client.get(u, follow_redirects=False)
        u = r.headers.get("location") or ""
        if not u:
            break
    return None, None


# ----------------------------------------------------------------- address and advertisements

ADDR = re.compile(r"(?i)^(?:локация|адрес|lokacija|adresa|location|address)\s*:?\s*(.*)$")
NOISE = re.compile(r"(?i)\bул\.|\b(?:улица|ulica|жк|белград|београд|beograd|belgrade|сербия|serbia)\b\.?|\([^)]*\)")


def address(text: str) -> str | None:
    """The street written after «Локация:», for the page and for the map."""
    ls = lines_of(text)
    for i, ln in enumerate(ls):
        m = ADDR.match(EMOJI.sub("", ln).strip())
        if not m:
            continue
        for a in (m.group(1), ls[i + 1] if i + 1 < len(ls) else ""):
            a = re.sub(r"\s+", " ", NOISE.sub(" ", URLS.sub("", EMOJI.sub("", a)))).strip(" ,.:;—–-")
            a = re.sub(r"(?i),?\s*район .*$", "", a).strip(" ,.")
            if 4 <= len(a) <= 60 and re.search(r"[^\W\d]{4}", a) and not re.match(r"(?i)район|рядом|центр|около|в \d", a) and not PHONE.search(a) \
                    and (re.search(r"\d", a) or not match_district(a, "beograd")):
                return a
    return None


SERVICE = re.compile(r"(?i)внж под ключ|открытие (?:ип|фирмы)|ип \+ внж|визаран|грузоперевоз|услуги переезда|обмен валют")


def is_service_ad(text: str) -> bool:
    """An advertisement of a service in a housing channel."""
    return bool(SERVICE.search(text or "")) and not re.search(r"(?i)\d\s?(?:м2|м²|m2|кв)", text or "")
