"""Public Telegram channels via the web preview t.me/s/<handle> (no account needed).

Photos from the preview CDN expire, so they are downloaded and stored locally.
"""
from __future__ import annotations

import hashlib
import io
import re
from datetime import datetime
from pathlib import Path

from bs4 import BeautifulSoup

from ..config import ROOT
from . import Http, log

MEDIA = ROOT / "media" / "tg"
_BG = re.compile(r"background-image:url\('([^']+)'\)")


def fetch_page(http: Http, handle: str, before: int | None = None) -> tuple[str | None, list[dict]]:
    url = f"https://t.me/s/{handle}" + (f"?before={before}" if before else "")
    r = http.get(url)
    if r is None or r.status_code != 200:
        return None, []
    soup = BeautifulSoup(r.text, "html.parser")
    title_el = soup.find("meta", property="og:title")
    title = title_el["content"] if title_el else handle
    posts = []
    for w in soup.select("div.tgme_widget_message[data-post]"):
        post = w["data-post"]
        try:
            mid = int(post.split("/")[-1])
        except ValueError:
            continue
        text_el = w.select_one("div.tgme_widget_message_text")
        if text_el:         # only real line breaks: a bold word or an emoji stays inside its line
            for br in text_el.find_all("br"):
                br.replace_with("\n")
        text = re.sub(r"[ \t]*\n[ \t]*", "\n", text_el.get_text("")).strip() if text_el else ""
        photos = []
        for a in w.select("a.tgme_widget_message_photo_wrap, i.link_preview_image"):
            m = _BG.search(a.get("style", ""))
            if m:
                photos.append(m.group(1))
        t = w.select_one("time[datetime]")
        when = None
        if t:
            try:
                when = datetime.fromisoformat(t["datetime"])
            except ValueError:
                pass
        if w.select_one(".tgme_widget_message_forwarded_from") and not text:
            continue
        posts.append({"id": mid, "text": text, "photos": photos, "posted_at": when,
                      "url": f"https://t.me/{post}"})
    return title, posts


def recent_posts(http: Http, handle: str, since_id: int, max_pages: int = 4, min_date=None):
    """Posts newer than since_id, oldest first."""
    out: dict[int, dict] = {}
    title = handle
    before = None
    for _ in range(max_pages):
        t, posts = fetch_page(http, handle, before)
        if t:
            title = t
        if not posts:
            break
        for p in posts:
            if p["id"] > since_id:
                out[p["id"]] = p
        oldest = min(p["id"] for p in posts)
        if oldest <= since_id or oldest <= 1:
            break
        dates = [p["posted_at"] for p in posts if p["posted_at"]]
        if min_date and dates and min(dates) < min_date:
            break
        before = oldest
    return title, [out[k] for k in sorted(out)]


def store_photos(http: Http, key: str, urls: list[str], limit: int = 10) -> list[str]:
    from PIL import Image

    MEDIA.mkdir(parents=True, exist_ok=True)
    saved = []
    for i, u in enumerate(urls[:limit]):
        name = hashlib.sha1(f"{key}:{i}".encode()).hexdigest()[:20] + ".webp"
        path = MEDIA / name
        if not path.exists():
            r = http.get(u)
            if r is None or r.status_code != 200:
                continue
            try:
                im = Image.open(io.BytesIO(r.content)).convert("RGB")
                im.thumbnail((1600, 1600))
                im.save(path, "WEBP", quality=82)
            except Exception as e:
                log.warning("photo %s: %s", u, e)
                continue
        saved.append(f"/media/tg/{name}")
    return saved


def media_path(url: str) -> Path | None:
    if url.startswith("/media/"):
        return ROOT / url.lstrip("/")
    return None
