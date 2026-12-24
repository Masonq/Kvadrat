"""Instant notifications: new listings that match saved searches → Telegram bot."""
from __future__ import annotations

import logging
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import tgapi
from .config import SITE_URL, key
from .filters import Filters, matches
from .i18n_bot import T, fmt_price, rooms_label
from .models import Listing, SavedSearch, SentNotice, User, now

log = logging.getLogger("notify")


def photo_for_tg(url: str) -> str | None:
    if not url:
        return None
    return SITE_URL + url if url.startswith("/") else url


def caption(x: Listing, lang: str, search_name: str) -> str:
    t = T[lang]
    lines = [f"<b>{fmt_price(x.price, x.deal, lang)}</b>"
             + (f" · {int(x.price_m2):,} €/m²".replace(",", ".") if x.price_m2 else "")]
    spec = [s for s in [rooms_label(x.rooms, lang), f"{x.m2:g} m²" if x.m2 else None,
                        (t["floor"].format(x.floor, f"/{x.total_floors}" if x.total_floors else "")
                         if x.floor is not None else None)] if s]
    if spec:
        lines.append(" · ".join(spec))
    place = ", ".join([p for p in [x.district, x.area if x.area != x.district else None] if p])
    if place:
        lines.append(place)
    if x.market_delta is not None and x.market_delta <= -7:
        lines.append(t["below"].format(abs(round(x.market_delta))))
    if x.advertiser == "owner":
        lines.append(t["owner"])
    lines.append("")
    lines.append(f"<i>{t['by_search']}: {search_name}</i>")
    return "\n".join(lines)


def send_listing(user: User, x: Listing, search_name: str) -> bool:
    lang = user.lang if user.lang in T else "sr"
    url = f"{SITE_URL}/l/{x.id}?src=bot"
    kb = {"inline_keyboard": [[{"text": T[lang]["open"], "web_app": {"url": url}}],
                              [{"text": T[lang]["source"], "url": x.url}]]}
    photo = photo_for_tg((x.photos or [None])[0])
    if photo:
        r = tgapi.call("sendPhoto", chat_id=user.tg_id, photo=photo, caption=caption(x, lang, search_name),
                       parse_mode="HTML", reply_markup=kb)
        if r and r.get("ok"):
            return True
    r = tgapi.call("sendMessage", chat_id=user.tg_id, text=caption(x, lang, search_name), parse_mode="HTML",
                   reply_markup=kb, link_preview_options={"is_disabled": True})
    if r and not r.get("ok") and r.get("error_code") == 403:
        user.bot_blocked = True
    return bool(r and r.get("ok"))


def run(s: Session, max_sends: int = 300) -> dict:
    if not key("BOT_TOKEN"):
        return {"skipped": "no BOT_TOKEN"}
    fresh = s.scalars(select(Listing).where(
        Listing.notified.is_(False), Listing.active.is_(True), Listing.is_canonical.is_(True),
        Listing.hidden_reason.is_(None), Listing.detail_done.is_(True), Listing.dedup_done.is_(True),
    ).order_by(Listing.first_seen)).all()
    searches = s.scalars(select(SavedSearch).where(SavedSearch.active.is_(True))).all()
    users = {u.id: u for u in s.scalars(select(User)).all()}
    sent = 0
    for x in fresh:
        x.notified = True
        # only genuinely new ads: posted within 2 days
        if x.posted_at and x.posted_at < now() - timedelta(days=2):
            continue
        for ss in searches:
            u = users.get(ss.user_id)
            if not u or not u.tg_id or u.bot_blocked or x.first_seen < ss.created_at:
                continue
            try:
                f = Filters(**ss.filters)
            except Exception:
                continue
            if not matches(x, f):
                continue
            try:
                with s.begin_nested():
                    s.add(SentNotice(search_id=ss.id, group_key=x.group_id or x.id))
            except IntegrityError:
                continue
            if sent >= max_sends:
                break
            if send_listing(u, x, ss.name):
                ss.sent_count += 1
                sent += 1
    return {"candidates": len(fresh), "sent": sent}
