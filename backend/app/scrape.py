"""Collector entry point.

  python -m app.scrape tick       every 10 min: new ads from sites + Telegram, details, duplicates, market, notify
  python -m app.scrape full       nightly: crawl everything, deactivate removed ads
  python -m app.scrape details N  backfill details for N listings
  python -m app.scrape tg         Telegram only
  python -m app.scrape photoqa N  check photos of N listings (cover choice, bad photos hidden)
"""
from __future__ import annotations

import fcntl
import json
import logging
import sys
import traceback
from datetime import timedelta

from sqlalchemy import func, select

from . import ai, geocode, notify, photoqa, pipeline, tgtext
from .config import REPORTS_DIR
from .db import Base, engine, session_scope
from .geo import match_district
from .models import Listing, RunLog, Source, now
from .scrapers import Http, cityexpert, fourzida, telegram
from .textparse import make_title, parse_text

log = logging.getLogger("scrape")
CITIES = ("beograd", "novi-sad")
SITE_SCRAPERS = {"4zida": fourzida, "cityexpert": cityexpert}

DEFAULT_SOURCES = [
    # handle, default city, default deal  (public channels readable via t.me/s/)
    ("beograd_stan", "beograd", "rent"),
    ("flattorentbelgrade", "beograd", "rent"),
    ("aqua_rs", "beograd", "rent"),
    ("beograd_arenda", "beograd", "rent"),
    ("nekretnine_srbija", None, None),
    ("belgrade_property", "beograd", None),
    ("novi_sad_rent", "novi-sad", "rent"),
    ("serbia_realty", None, None),
]


# (table, column, type) — added only when missing, so a running collector never blocks a deploy
MIGRATIONS = [
    ("listings", "search_text", "TEXT"),
    ("listings", "geo_tried", "BOOLEAN"),
    ("listings", "photo_ok", "BOOLEAN"), ("listings", "photo_qa", "JSONB"), ("listings", "qscore", "INTEGER"),
    ("listings", "owner_id", "INTEGER"), ("listings", "status", "VARCHAR(12)"), ("listings", "contacts", "JSONB"),
    ("listings", "expires_at", "TIMESTAMPTZ"), ("listings", "bumped_at", "TIMESTAMPTZ"), ("listings", "views", "INTEGER"),
    ("listings", "contact_clicks", "INTEGER"), ("listings", "reject_reason", "VARCHAR(300)"),
    ("users", "role", "VARCHAR(12)"), ("users", "onboarded", "BOOLEAN"), ("users", "phone", "VARCHAR(32)"),
    ("users", "contacts", "JSONB"), ("users", "agency", "VARCHAR(120)"), ("users", "bio", "TEXT"),
    ("users", "avatar", "VARCHAR(200)"), ("users", "slug", "VARCHAR(40) UNIQUE"), ("users", "ref_code", "VARCHAR(12) UNIQUE"),
    ("users", "referred_by", "INTEGER"), ("users", "bump_credits", "INTEGER"), ("users", "partner", "BOOLEAN"),
    ("users", "trusted", "BOOLEAN"), ("users", "banned", "BOOLEAN"),
    ("users", "email", "VARCHAR(160) UNIQUE"), ("users", "pass_hash", "VARCHAR(200)"), ("users", "is_admin", "BOOLEAN"), ("users", "is_mod", "BOOLEAN"),
    ("users", "prefs", "JSONB"), ("saved_searches", "seen_at", "TIMESTAMPTZ"),
    ("favorites", "notified_price", "INTEGER"), ("users", "price_alerts", "BOOLEAN"),
    ("listings", "top_until", "TIMESTAMPTZ"), ("listings", "color_until", "TIMESTAMPTZ"), ("users", "ghost", "BOOLEAN"),
    ("providers", "claim", "VARCHAR(32) UNIQUE"),
]


def init_db():
    Base.metadata.create_all(engine)
    with engine.begin() as c:
        for table, col, typ in MIGRATIONS:
            have = c.exec_driver_sql(
                "SELECT 1 FROM information_schema.columns WHERE table_name=%s AND column_name=%s", (table, col)).first()
            if not have:
                c.exec_driver_sql("SET LOCAL lock_timeout = '20s'")
                c.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {col} {typ}")
    with session_scope() as s:
        for x in s.scalars(select(Listing).where(Listing.search_text.is_(None)).limit(50000)):
            pipeline.set_search_text(x)
    with session_scope() as s:
        have = set(s.scalars(select(Source.handle)))
        for h, c, d in DEFAULT_SOURCES:
            if h not in have:
                s.add(Source(handle=h, city=c, deal=d))


# ----------------------------------------------------------------- sites

def crawl_sites(http: Http, full: bool, stats: dict):
    started = now()
    for name, mod in SITE_SCRAPERS.items():
        for city in CITIES:
            for deal in ("rent", "daily", "sale"):
                key = f"{name}:{city}:{deal}"
                st = stats.setdefault(key, {"seen": 0, "new": 0})
                known_pages = [0]

                def stop(batch, _name=name):
                    if full:
                        return False
                    with session_scope() as s:
                        ids = [str(b["source_id"]) for b in batch]
                        n = s.scalar(select(func.count()).where(Listing.source == _name, Listing.source_id.in_(ids))) or 0
                    known_pages[0] = known_pages[0] + 1 if n >= len(batch) else 0
                    return known_pages[0] >= 2

                pages = 2000 if full else 15
                batch_items = []
                try:
                    for item in mod.crawl(http, city, deal, pages, stop):
                        batch_items.append(item)
                        if len(batch_items) >= 60:
                            _save(batch_items, st)
                            batch_items = []
                    _save(batch_items, st)
                except Exception as e:
                    st["error"] = str(e)[:300]
                    log.exception("crawl %s", key)
                    continue
                if full and st["seen"] > 20:
                    with session_scope() as s:
                        st["gone"] = pipeline.mark_unseen_inactive(s, name, city, deal, started)


def _save(items, st):
    if not items:
        return
    with session_scope() as s:
        for d in items:
            _, created = pipeline.upsert(s, d)
            st["seen"] += 1
            st["new"] += int(created)


def fetch_details(http: Http, limit: int, stats: dict):
    done = gone = 0
    with session_scope() as s:
        ids = s.scalars(select(Listing.id).where(Listing.detail_done.is_(False), Listing.active.is_(True),
                                                 Listing.detail_tries < 4)
                        .order_by(Listing.posted_at.desc()).limit(limit)).all()
    for lid in ids:
        with session_scope() as s:
            x = s.get(Listing, lid)
            mod = SITE_SCRAPERS.get(x.source)
            if not mod:
                x.detail_done = True
                continue
            det = mod.detail(http, x.source_id)
            if det is None:
                x.detail_tries = (x.detail_tries or 0) + 1
                continue
            pipeline.apply_detail(x, det)
            done += 1
            gone += int(bool(det.get("gone")))
    stats["details"] = {"done": done, "gone": gone, "queued": len(ids)}


# ----------------------------------------------------------------- telegram

def ingest_post(s, http: Http, src: Source, title: str, p: dict) -> str:
    text = p["text"] or ""
    if len(text) < 40:
        return "short"
    rules = parse_text(text, src.city, src.deal)
    if rules.get("is_request"):
        return "request"
    if tgtext.is_service_ad(text):
        return "service"
    data = dict(rules)
    data["address"] = tgtext.address(text)
    if ai.enabled():
        got = ai.parse_post(text)
        if got:
            if got.get("kind") in ("request", "other"):
                return got["kind"]
            for k, v in got.items():
                if v is not None and k not in ("kind",):
                    data[k] = v
            if got.get("city") == "other":
                return "other_city"
    if data.get("city") not in CITIES:
        data["city"] = rules.get("city") or src.city
    if data.get("city") not in CITIES:
        return "no_city"
    if data.get("deal") not in ("sale", "rent", "daily"):
        data["deal"] = src.deal or "rent"
    if data.get("district"):
        data["district"] = match_district(data["district"], data["city"]) or rules.get("district")
    for k in ("price", "m2", "deposit"):
        try:
            data[k] = float(data[k]) if data.get(k) is not None else None
        except (TypeError, ValueError):
            data[k] = None
    try:
        data["rooms"] = float(data["rooms"]) if data.get("rooms") is not None else None
    except (TypeError, ValueError):
        data["rooms"] = None
    if not p["photos"]:
        return "no_photo"
    photos = telegram.store_photos(http, f"{src.handle}/{p['id']}", p["photos"])
    if not photos:
        return "no_photo"
    d = {
        "source": "tg", "source_id": f"{src.handle}/{p['id']}", "source_name": title or src.handle,
        "url": p["url"], "deal": data["deal"], "city": data["city"], "district": data.get("district"),
        "address": data.get("address"), "price": data.get("price"), "m2": data.get("m2"), "rooms": data.get("rooms"),
        "floor": data.get("floor"), "total_floors": data.get("total_floors"), "furnished": data.get("furnished"),
        "pets": data.get("pets"), "elevator": data.get("elevator"), "parking": data.get("parking"),
        "terrace": data.get("terrace"), "ac": data.get("ac"), "deposit": data.get("deposit"),
        "advertiser": data.get("advertiser"),
        "title": data.get("title") or make_title(data), "description": text, "lang": data.get("lang") or rules["lang"],
        "photos": photos, "posted_at": p["posted_at"], "needs_detail": False,
    }
    pipeline.upsert(s, d)
    return "ok"


def crawl_telegram(http: Http, stats: dict):
    with session_scope() as s:
        sources = s.scalars(select(Source).where(Source.active.is_(True))).all()
    for src in sources:
        st = stats.setdefault(f"tg:{src.handle}", {})
        try:
            first = src.last_post_id == 0
            title, posts = telegram.recent_posts(http, src.handle, src.last_post_id, max_pages=30 if first else 12,
                                                   min_date=now() - timedelta(days=30))
            with session_scope() as s:
                srcdb = s.get(Source, src.id)
                srcdb.title = title
                srcdb.last_run = now()
                srcdb.last_error = None
                for p in posts:
                    if p["posted_at"] and p["posted_at"] < now() - timedelta(days=30):
                        srcdb.last_post_id = max(srcdb.last_post_id, p["id"])
                        continue
                    with s.begin_nested():
                        res = ingest_post(s, http, srcdb, title, p)
                    st[res] = st.get(res, 0) + 1
                    if res == "ok":
                        srcdb.taken += 1
                    else:
                        srcdb.skipped += 1
                    srcdb.last_post_id = max(srcdb.last_post_id, p["id"])
        except Exception as e:
            log.exception("tg %s", src.handle)
            st["error"] = str(e)[:300]
            with session_scope() as s:
                srcdb = s.get(Source, src.id)
                srcdb.last_error = str(e)[:500]


def reparse_tg(limit: int, stats: dict):
    """Fill facts missing on Telegram listings: rules v2 always, AI when a key is configured."""
    RULES_V = 3
    if not ai.enabled():
        limit = 1500        # rules alone take milliseconds
    done = 0
    with session_scope() as s:
        rows = s.scalars(select(Listing).where(Listing.source == "tg", Listing.active.is_(True))
                         .order_by(Listing.id.desc()).limit(3000)).all()
        todo = [x for x in rows if (x.raw or {}).get("rv", 0) < RULES_V or (ai.enabled() and not (x.raw or {}).get("ai"))]
        for x in todo[:limit]:
            raw = dict(x.raw or {})
            data = parse_text(x.description or "", x.city, x.deal)
            if tgtext.is_service_ad(x.description or ""):
                x.active = False
            data["address"] = tgtext.address(x.description or "")
            fix = tgtext.rent_price(x.description or "") if x.deal == "rent" else None
            if fix and fix != x.price:      # an old misreading, not a price change
                x.price, x.price_history = fix, [{"t": (x.posted_at or now()).isoformat(), "p": fix}]
                stats["prices_fixed"] = stats.get("prices_fixed", 0) + 1
            if ai.enabled() and not raw.get("ai"):
                got = ai.parse_post(x.description or "")
                raw["ai"] = 1 if got else 0
                if got and got.get("kind") in ("request", "other"):
                    x.active = False
                if got:
                    data.update({k: v for k, v in got.items() if v is not None})
            for k in ("m2", "rooms", "floor", "total_floors", "furnished", "pets", "elevator", "parking", "terrace", "ac",
                      "deposit", "advertiser", "address"):
                v = data.get(k)
                if v is not None and getattr(x, k) is None:
                    try:
                        setattr(x, k, float(v) if k in ("m2", "rooms", "deposit") else (int(v) if k in ("floor", "total_floors") else v))
                    except (TypeError, ValueError):
                        pass
            if not x.district and data.get("district"):
                x.district = match_district(str(data["district"]), x.city) or None
                if not x.geo_exact and x.district and not x.geo_tried:
                    x.lat = x.lng = None
                    pipeline.ensure_point(x)
            if data.get("title") and raw.get("ai"):
                x.title = str(data["title"])[:300]
            elif not raw.get("ai"):
                x.title = make_title({"rooms": x.rooms, "m2": x.m2, "district": x.district})
            raw["rv"] = RULES_V
            x.raw = raw
            pipeline._price_m2(x)
            pipeline.set_search_text(x)
            done += 1
    stats["reparsed_tg"] = done


# ----------------------------------------------------------------- jobs

def translate_new(limit: int | None = None) -> dict:
    """Russian texts are ready before anybody opens the page. Without a key the free service gets a small, slow portion."""
    import time
    from .extra import untranslated
    limit = limit or (90 if ai.enabled() else 25)
    done = bad = 0
    with session_scope() as s:
        ids = list(s.scalars(select(Listing.id).where(*untranslated()).order_by(Listing.posted_at.desc()).limit(limit)))
    for i in ids:
        with session_scope() as s:
            x = s.get(Listing, i)
            title, text, lang = x.title or "", x.description or "", x.lang or "sr"
        tr = ai.translate(title, text, "ru", lang)
        if not tr:
            bad += 1
            if bad >= 3:        # the service is tired: the next run goes on from here
                break
            continue
        with session_scope() as s:
            x = s.get(Listing, i, with_for_update=True)
            if x and (x.description or "") == text:
                x.translations = {**(x.translations or {}), "ru": tr}
                done += 1
        if not ai.enabled():
            time.sleep(1.5)
    return {"done": done, "failed": bad}


def post_process(http: Http, stats: dict):
    with session_scope() as s:
        stats["merged"] = pipeline.dedup_pending(s, http, limit=1500)
    with session_scope() as s:
        stats["expired_tg"] = pipeline.deactivate_stale(s)
        pipeline.recompute_market(s)
    with session_scope() as s:
        stats["notify"] = notify.run(s)


def job(name: str, arg: str | None = None):
    init_db()
    if name == "texts":         # after an update: better rules for what is already collected; does not wait for a running crawl
        stats = {}
        reparse_tg(3000, stats)
        stats["map_links"] = geocode.links(3000, 900)
        with session_scope() as s:
            pipeline.recompute_market(s)
        write_report(name, stats, None)
        return
    lock = open("/tmp/kvart-scrape.lock", "w")
    try:
        # the photo check after an update waits for the crawl: it used to give up here, and the photos stayed unchecked
        fcntl.flock(lock, fcntl.LOCK_EX if name == "photoqa" else fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print("already running")
        return
    http = Http()
    stats: dict = {}
    with session_scope() as s:
        rl = RunLog(job=name)
        s.add(rl)
        s.flush()
        rid = rl.id
    err = None
    try:
        if name == "tick":
            crawl_sites(http, False, stats)
            crawl_telegram(http, stats)
            reparse_tg(60, stats)
            fetch_details(http, 400, stats)
            stats["map_links"] = geocode.links(400)
            stats["geocoded"] = geocode.run(60)
            post_process(http, stats)
            stats["photoqa"] = photoqa.run(500)
            stats["rooms"] = photoqa.mark_rooms(150)
            stats["colors"] = photoqa.mark_colors(500)
            try:
                from . import api  # noqa: F401 — loads accounts/engage in the right order (they import api)
                from . import accounts
                stats["partners"] = accounts.recheck_partners(30)
                from . import engage
                stats["price_drops"] = engage.price_drops()
                from . import kvart
                stats["search_notices"] = kvart.search_notices()
                from . import more
                stats["eur_rsd"] = more.refresh_rate()
                stats["translated"] = translate_new()
            except Exception as e:  # never break the crawl because of partner checks
                stats["partners_err"] = str(e)[:200]
        elif name == "full":
            crawl_sites(http, True, stats)
            fetch_details(http, 1500, stats)
            stats["geocoded"] = geocode.run(200)
            post_process(http, stats)
            try:
                from . import sweep
                stats["sweep"] = sweep.run()
            except Exception as e:  # cleaning must not spoil the crawl
                stats["sweep_err"] = str(e)[:200]
        elif name == "photoqa":
            stats["photoqa"] = photoqa.run(int(arg or 4000))
            stats["rooms"] = photoqa.mark_rooms(3000)
            stats["colors"] = photoqa.mark_colors(4000)
        elif name == "geocode":
            stats["geocoded"] = geocode.run(int(arg or 300))
        elif name == "details":
            fetch_details(http, int(arg or 500), stats)
            post_process(http, stats)
        elif name == "tg":
            crawl_telegram(http, stats)
            post_process(http, stats)
        elif name == "post":
            post_process(http, stats)
        else:
            raise SystemExit(__doc__)
    except Exception:
        err = traceback.format_exc()
        log.error(err)
    with session_scope() as s:
        rl = s.get(RunLog, rid)
        rl.finished_at = now()
        rl.stats = stats
        rl.error = err
    write_report(name, stats, err)


def write_report(name: str, stats: dict, err: str | None):
    REPORTS_DIR.mkdir(exist_ok=True)
    with session_scope() as s:
        rows = s.execute(select(Listing.source, Listing.city, Listing.deal, func.count())
                         .where(Listing.active.is_(True), Listing.is_canonical.is_(True), Listing.hidden_reason.is_(None))
                         .group_by(Listing.source, Listing.city, Listing.deal)).all()
        hidden = s.execute(select(Listing.hidden_reason, func.count()).where(Listing.hidden_reason.is_not(None))
                           .group_by(Listing.hidden_reason)).all()
    rep = {"job": name, "at": now().isoformat(), "stats": stats, "error": err,
           "live": {f"{a}:{b}:{c}": n for a, b, c, n in rows}, "hidden": dict(hidden)}
    (REPORTS_DIR / f"scrape-{name}.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1, default=str))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    job(sys.argv[1] if len(sys.argv) > 1 else "tick", sys.argv[2] if len(sys.argv) > 2 else None)
