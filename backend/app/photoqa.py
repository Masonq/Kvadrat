"""Photo quality: every listing's photos are checked, the best real photo becomes the cover,
floor plans / renders / agency banners go to the end (or away), and listings without a single
decent real photo are hidden. Also gives each listing a 0..100 quality score used for ranking.

Calibrated on ~750 real covers from 4zida / CityExpert / Telegram (Nov 2026):
  real photos: histogram entropy 6.9..7.6, top-6 colours ≤ 0.2 of the image;
  plans, 3D renders, tables, logos: entropy < 5 or top-6 colours > 0.42;
  smooth white walls are still sharp ≥ 10 — only < 3.5 is real blur.
"""
from __future__ import annotations

import io
import logging
import math

from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import httpx
from PIL import Image, ImageFilter, ImageOps, ImageStat
from sqlalchemy import cast, func, or_, select
from sqlalchemy.dialects.postgresql import JSONPATH

from . import rooms
from .db import session_scope
from .models import Listing

log = logging.getLogger("photoqa")
MAX_CHECK = 8
STOCK_MIN_GROUPS = 3      # the same picture on 3+ different apartments = agency banner / logo / stock
UA = {"User-Agent": "Mozilla/5.0 (KvartBot photo check)"}

try:
    from pillow_heif import register_heif_opener
    register_heif_opener()
except Exception:  # optional
    pass


def _media_root():
    from .config import ROOT
    return ROOT / "media"


def _small_url(u: str) -> tuple[str, bool]:
    """4zida URLs are signed (imgproxy) — they must be fetched exactly as given. Returns (url, size_is_known)."""
    return u, True


def _load(u: str) -> tuple[Image.Image | None, bool]:
    try:
        if u.startswith("/media/"):
            return Image.open(_media_root() / u[len("/media/"):]), True
        url, known = _small_url(u)
        r = httpx.get(url, headers=UA, timeout=20, follow_redirects=True)
        if r.status_code != 200 or len(r.content) < 600:
            return None, True
        return Image.open(io.BytesIO(r.content)), known
    except Exception:
        return None, True


def dhash(g: Image.Image) -> str:
    s = g.resize((9, 8), Image.LANCZOS)
    px = list(s.getdata())
    bits = 0
    for row in range(8):
        for col in range(8):
            bits = (bits << 1) | (px[row * 9 + col] > px[row * 9 + col + 1])
    return f"{bits:016x}"


def top_color(im: Image.Image) -> str:
    """The colour of the upper edge of a photo as the phone shows it: cut to a square, the strip along the top."""
    im = ImageOps.exif_transpose(im).convert("RGB")
    im = ImageOps.fit(im, (64, 64), Image.BOX)
    r, g, b = im.crop((0, 0, 64, 3)).resize((1, 1), Image.BOX).getpixel((0, 0))
    return f"#{r:02x}{g:02x}{b:02x}"


def analyze(im: Image.Image, size_known: bool = True) -> dict:
    """Score one photo 0..100 and say what it is: photo | graphic | tiny | dark | blurry."""
    im = ImageOps.exif_transpose(im).convert("RGB")
    W, H = im.size
    sm = im.copy()
    sm.thumbnail((384, 384))
    g = sm.convert("L")
    st = ImageStat.Stat(g)
    mean, std = st.mean[0], st.stddev[0]
    sharp = ImageStat.Stat(g.filter(ImageFilter.Kernel((3, 3), [0, 1, 0, 1, -4, 1, 0, 1, 0], 1, 128))).stddev[0]
    hist = g.histogram()
    n = sum(hist)
    ent = -sum((h / n) * math.log2(h / n) for h in hist if h)
    q = sm.copy()
    q.thumbnail((160, 160))
    qh = sorted(q.quantize(colors=64, method=Image.Quantize.MEDIANCUT).histogram(), reverse=True)
    top6 = sum(qh[:6]) / max(1, sum(qh))
    ar = W / H

    s, kind = 100, "photo"
    if ent < 5.0 or top6 > 0.42:
        kind, s = "graphic", 20            # floor plan, 3D render, table, logo, text banner
    side = min(W, H)
    if size_known and side < 300:
        kind, s = ("tiny" if kind == "photo" else kind), min(s, 35)
    elif size_known and side < 420:
        s -= 15
    if mean < 40:
        kind, s = ("dark" if kind == "photo" else kind), min(s, 30)
    elif mean < 65:
        s -= 12
    if mean > 238 and std < 25:
        s -= 30
    if sharp < 3.5:
        kind, s = ("blurry" if kind == "photo" else kind), min(s, 30)
    elif sharp < 6:
        s -= 15
    if ar > 2.6 or ar < 0.38:
        s -= 25                             # thin strips / screenshots of long pages
    return {"s": max(0, int(s)), "k": kind, "h": dhash(g)}


def finalize(x: Listing, stock: set[str]):
    """Reorder photos, decide whether the listing is good enough, compute qscore."""
    qa = list(x.photo_qa or [])
    for p in qa:
        if p.get("h") in stock and p.get("k") != "broken":
            p["k"], p["s"] = "stock", 0
    by_url = {p["u"]: p for p in qa if p["k"] != "broken"}   # failed downloads count as «not checked»
    real = [p for p in qa if p["k"] == "photo" and p["s"] >= 50]
    if not by_url:
        # nothing could be downloaded (network hiccup / dead CDN) — never hide for that; retry a few times
        raw = dict(x.raw or {})
        raw["pqa_tries"] = raw.get("pqa_tries", 0) + 1
        x.raw = raw
        x.photo_ok = False if raw["pqa_tries"] >= 4 else None
        if x.photo_ok is None:
            x.photo_qa = None
        return
    if x.source != "user":
        # cover: the first strong real photo among the first few, else the best real one
        cover = next((p for p in real[:4] if p["s"] >= 80), None) or (max(real, key=lambda p: p["s"]) if real else None)
        rest_real = [p["u"] for p in qa if p["k"] == "photo" and (not cover or p["u"] != cover["u"])]
        weak = [p["u"] for p in qa if p["k"] in ("tiny", "dark", "blurry")]
        graphic = [p["u"] for p in qa if p["k"] == "graphic"]
        unchecked = [u for u in (x.photos or []) if u not in by_url]
        order = ([cover["u"]] if cover else []) + rest_real + unchecked + weak + graphic   # stock dropped
        if order and order != list(x.photos or []):
            x.photos = order
    best = max((p["s"] for p in real), default=0)
    # at least two decent real photos: one-picture ads are usually an agency banner or a placeholder
    x.photo_ok = len(real) >= 2
    nreal = len(real) + max(0, len(x.photos or []) - len(qa)) * (1 if real else 0)
    base = {0: 0, 1: 20, 2: 40, 3: 52, 4: 60}.get(nreal, 68)
    sc = base + best * 0.15
    if x.description and len(x.description) >= 120:
        sc += 5
    if x.m2:
        sc += 3
    if x.rooms:
        sc += 2
    if x.geo_exact:
        sc += 5
    if x.district:
        sc += 2
    x.qscore = int(min(100, sc))


def _check_one(item: tuple[int, list[str]]) -> tuple[int, list[dict]]:
    lid, photos = item
    out = []
    for u in photos[:MAX_CHECK]:
        im, known = _load(u)
        if im is None:
            out.append({"u": u, "s": 0, "k": "broken", "h": None})
            continue
        try:
            out.append({"u": u, **analyze(im, known), "c": top_color(im), **({"r": r} if (r := rooms.look(im)) else {})})
        except Exception:
            out.append({"u": u, "s": 0, "k": "broken", "h": None})
    return lid, out


def _index(s):
    rows = s.execute(select(Listing.id, Listing.group_id, Listing.city, Listing.deal, Listing.price, Listing.m2, Listing.rooms, Listing.district, Listing.photo_qa)
                     .where(Listing.photo_qa.is_not(None), Listing.active.is_(True))).all()
    hashes = {r.id: {p["h"] for p in (r.photo_qa or []) if p.get("h")} for r in rows}
    by_hash: dict[str, set[int]] = {}
    for lid, hs in hashes.items():
        for h in hs:
            by_hash.setdefault(h, set()).add(lid)
    return {r.id: r for r in rows}, hashes, by_hash


def stock_hashes(meta, hashes, by_hash) -> set[str]:
    """One picture on 4+ different apartments whose other photos differ = agency banner / logo / stock.
    (Re-posts of the same flat share several photos — those are duplicates, not stock.)"""
    out = set()
    for h, ids in by_hash.items():
        groups = {meta[i].group_id for i in ids}
        if len(groups) < 4:
            continue
        lst = list(ids)[:12]
        pairs = [(a, b) for k, a in enumerate(lst) for b in lst[k + 1:] if meta[a].group_id != meta[b].group_id]
        lone = sum(1 for a, b in pairs if len(hashes[a] & hashes[b]) == 1)
        if pairs and lone / len(pairs) >= 0.6:
            out.add(h)
    return out


def merge_same(s, meta, hashes, stock) -> int:
    """One flat given twice with the same price, size, rooms and district: then one picture in common is enough, also when it was saved anew."""
    from .pipeline import regroup
    by: dict[tuple, list[int]] = {}
    for x in meta.values():
        if x.price and x.m2 and x.rooms and x.district:
            by.setdefault((x.city, x.deal, x.price, x.m2, x.rooms, x.district), []).append(x.id)
    merged, group = 0, {i: r.group_id for i, r in meta.items()}
    for ids in by.values():
        bits = {i: [int(h, 16) for h in hashes[i] - stock] for i in ids[:60]}
        for k, a in enumerate(bits):
            for b in list(bits)[k + 1:]:
                if group[a] == group[b] or not any((p ^ q).bit_count() <= 4 for p in bits[a] for q in bits[b]):
                    continue
                keep, drop = sorted((group[a], group[b]))
                for x in s.scalars(select(Listing).where(Listing.group_id == drop)):
                    x.group_id = keep
                s.flush()
                regroup(s, keep)
                merged += 1
                group = {i: keep if g == drop else g for i, g in group.items()}
    return merged


def merge_by_photos(s, meta, hashes, by_hash, stock) -> int:
    """Same flat posted several times (often by one agency): 2+ identical photos, same deal/city, price ±15%."""
    from .pipeline import regroup
    merged = 0
    done = set()
    for lid, hs in hashes.items():
        hs = hs - stock
        if len(hs) < 2:
            continue
        cand = Counter(o for h in hs for o in by_hash.get(h, ()) if o != lid)
        for o, n in cand.items():
            if n < 2 or (lid, o) in done:
                continue
            done.add((o, lid))
            a, b = meta[lid], meta[o]
            if a.group_id == b.group_id or a.city != b.city or a.deal != b.deal:
                continue
            if a.price and b.price and abs(a.price - b.price) > 0.15 * max(a.price, b.price):
                continue
            keep, drop = sorted((a.group_id, b.group_id))
            for x in s.scalars(select(Listing).where(Listing.group_id == drop)):
                x.group_id = keep
            s.flush()
            regroup(s, keep)
            merged += 1
            meta = {**meta}
            # keep the in-memory view in step so chains (A~B~C) collapse into one group
            for k2, r in list(meta.items()):
                if r.group_id == drop:
                    meta[k2] = r._replace(group_id=keep)
    return merged


def mark_colors(limit: int = 500, workers: int = 10) -> int | str:
    """The colour of the first photo of the flats checked before it was kept with the rest. It must never stop the crawl."""
    def look(item: tuple[int, str]) -> tuple[int, str, str]:
        im, _ = _load(item[1])
        try:
            return *item, top_color(im) if im else ""
        except Exception:
            return *item, ""
    try:
        with session_scope() as s:
            todo = [(i, p[0]) for i, p in s.execute(select(Listing.id, Listing.photos).where(
                Listing.active.is_(True), Listing.is_canonical.is_(True), Listing.photo_ok.is_(True), func.jsonb_array_length(Listing.photos) > 0,
                func.jsonb_path_exists(Listing.photo_qa, cast("$[0]", JSONPATH)), ~func.jsonb_path_exists(Listing.photo_qa, cast("$[*].c", JSONPATH)))
                .order_by(Listing.qscore.desc().nulls_last(), Listing.posted_at.desc()).limit(limit))]
        with ThreadPoolExecutor(workers) as ex:
            found = list(ex.map(look, todo))
        with session_scope() as s:
            for lid, u, c in found:
                x = s.get(Listing, lid)
                if x and x.photo_qa:      # "" says: looked at, nothing came; the page then asks for the colour itself
                    qa = [{**p, "c": c} if p["u"] == u else dict(p) for p in x.photo_qa]
                    if not any("c" in p for p in qa):
                        qa[0]["c"] = ""
                    x.photo_qa = qa
        return len(found)
    except Exception as e:
        log.exception("colors")
        return str(e)[:200]


def _find_room(item: tuple[int, list[dict]]) -> tuple[int, dict[str, str]]:
    """Looks through the photos in their order and stops at the first good room."""
    lid, l = item
    out = {}
    for p in l:
        im, _ = _load(p["u"])
        r = rooms.look(im) if im else None
        if r:
            out[p["u"]] = r
            if r == "room":
                break
    return lid, out


def mark_rooms(limit: int = 150, workers: int = 10) -> int | str:
    """Photos checked before rooms.py appeared: the best flats first, a few photos of each. It must never stop the crawl."""
    try:
        return _mark_rooms(limit, workers) if rooms.ready() else 0
    except Exception as e:
        log.exception("rooms")
        return str(e)[:200]


def _mark_rooms(limit: int, workers: int) -> int:
    n = 0
    while n < limit:
        with session_scope() as s:
            todo = []
            # every listing looked at gets a mark, also when nothing could be loaded: it must not stand in the queue for ever
            for x in s.scalars(select(Listing).where(Listing.active.is_(True), Listing.is_canonical.is_(True), Listing.hidden_reason.is_(None), Listing.photo_ok.is_(True),
                                                     func.jsonb_path_exists(Listing.photo_qa, cast("$[0]", JSONPATH)),
                                                     ~func.jsonb_path_exists(Listing.photo_qa, cast("$[*].r", JSONPATH)))
                               .order_by(Listing.qscore.desc().nulls_last(), Listing.posted_at.desc()).limit(min(200, limit - n))):
                qa = {p["u"]: p for p in x.photo_qa or []}
                todo.append((x.id, [qa[u] for u in x.photos or [] if u in qa and qa[u]["k"] == "photo" and qa[u]["s"] >= 50][:6]))
        if not todo:
            break
        with ThreadPoolExecutor(workers) as ex:
            found = dict(ex.map(_find_room, todo))
        with session_scope() as s:
            for lid, r in found.items():
                x = s.get(Listing, lid)
                if x and x.photo_qa:
                    qa = [{**p, "r": r[p["u"]]} if p["u"] in r else dict(p) for p in x.photo_qa]
                    if not r:
                        qa[0]["r"] = "?"
                    x.photo_qa = qa
        n += len(todo)
    return n


def run(limit: int = 200, workers: int = 10, part: int = 300) -> dict:
    """In parts: what has been checked is on the site at once and is kept when the run is cut short."""
    with session_scope() as s:
        todo = s.execute(select(Listing.id, Listing.photos).where(
            Listing.active.is_(True), Listing.photo_ok.is_(None), Listing.photos.is_not(None),
            or_(Listing.detail_done.is_(True), Listing.detail_tries >= 4))   # one small preview says nothing about the listing
            .order_by(Listing.posted_at.desc()).limit(limit)).all()
    out: dict = {"checked": 0, "kinds": {}, "stock": 0, "merged": 0, "hidden_bad_photo": 0}
    for i in range(0, max(1, len(todo)), part):
        r = _run(todo[i:i + part], workers)
        out = {"checked": out["checked"] + r["checked"], "kinds": dict(Counter(out["kinds"]) + Counter(r["kinds"])), "stock": r["stock"],
               "merged": out["merged"] + r["merged"], "hidden_bad_photo": out["hidden_bad_photo"] + r["hidden_bad_photo"]}
    with session_scope() as s:      # also flats checked long ago
        meta, hashes, by_hash = _index(s)
        out["merged"] += merge_same(s, meta, hashes, stock_hashes(meta, hashes, by_hash))
    return out


def _run(todo: list, workers: int) -> dict:
    from .pipeline import quality
    with ThreadPoolExecutor(workers) as ex:
        results = dict(ex.map(_check_one, [(i, list(p or [])) for i, p in todo]))
    kinds: Counter = Counter()
    hidden = 0
    with session_scope() as s:
        for lid, qa in results.items():
            x = s.get(Listing, lid)
            if x is None:
                continue
            x.photo_qa = qa
            kinds.update(p["k"] for p in qa)
        s.flush()
        meta, hashes, by_hash = _index(s)
        stock = stock_hashes(meta, hashes, by_hash)
        merged = merge_by_photos(s, meta, hashes, by_hash, stock)
        # new stock hashes may also affect listings checked earlier
        touched = set(results)
        if stock:
            for x in s.scalars(select(Listing).where(Listing.photo_qa.is_not(None), Listing.active.is_(True))):
                if x.id in touched or any(p.get("h") in stock and p.get("k") != "stock" for p in x.photo_qa or []):
                    finalize(x, stock)
                    x.hidden_reason = quality(x)
                    hidden += x.hidden_reason == "bad_photo"
        else:
            for lid in touched:
                x = s.get(Listing, lid)
                finalize(x, stock)
                x.hidden_reason = quality(x)
                hidden += x.hidden_reason == "bad_photo"
    return {"checked": len(results), "kinds": dict(kinds), "stock": len(stock), "merged": merged, "hidden_bad_photo": hidden}
