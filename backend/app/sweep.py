"""Nightly cleaning of photos nobody can see any more.   python -m app.sweep [dry]

  - a Telegram flat that left the site long ago (KEEP_DAYS after the post) keeps only its first photo;
  - files no row of the database mentions are removed: replaced photos, deleted flats, unfinished uploads.
Fresh files are left alone (people's own photos for a month: an unfinished form lives only in the browser), and when more than half of the files would go, nothing is removed: that is a fault, not rubbish."""
from __future__ import annotations

import re
import sys
import time
from datetime import timedelta

from sqlalchemy import select, text

from .config import ROOT
from .db import session_scope
from .models import Listing, now

MEDIA = ROOT / "media"
KEEP_DAYS, GRACE_DAYS, MAX_SHARE = 90, {"tg": 7, "u": 30}, 0.5
NAME = re.compile(r"/media/(?:tg|u)/([0-9a-f]{20,24}\.webp)")


def thin(s) -> int:
    """Flats that are gone: one photo is enough for favourites and chats."""
    n = 0
    for x in s.scalars(select(Listing).where(Listing.source == "tg", Listing.active.is_(False),
                                             Listing.posted_at < now() - timedelta(days=KEEP_DAYS))):
        if len(x.photos or []) > 1:
            x.photos = x.photos[:1]
            x.photo_qa = [p for p in x.photo_qa or [] if p.get("u") in x.photos] or None
            n += 1
    return n


def mentioned(s) -> set[str]:
    """Every photo name written anywhere: no list of places to keep up to date."""
    cols = s.execute(text("select table_name, column_name from information_schema.columns where table_schema = 'public' "
                          "and data_type in ('text', 'character varying', 'json', 'jsonb', 'ARRAY')")).all()
    out: set[str] = set()
    for t, c in cols:
        for (v,) in s.execute(text(f'select "{c}"::text from "{t}" where "{c}"::text like :p'), {"p": "%/media/%"}):
            out.update(NAME.findall(v or ""))
    return out


def run(dry: bool = False) -> dict:
    with session_scope() as s:
        thinned = 0 if dry else thin(s)
    with session_scope() as s:
        keep = mentioned(s)
    files = [p for d in ("tg", "u") if (MEDIA / d).is_dir() for p in (MEDIA / d).glob("*.webp")]
    t = time.time()
    gone = [p for p in files if p.name not in keep and p.stat().st_mtime < t - GRACE_DAYS[p.parent.name] * 86400]
    out = {"files": len(files), "thinned": thinned, "removed": 0, "mb": 0}
    if not keep or (len(files) > 200 and len(gone) > len(files) * MAX_SHARE):
        return {**out, "stopped": f"{len(gone)} of {len(files)} files would go"} if gone else out
    size = sum(p.stat().st_size for p in gone)
    if not dry:
        for p in gone:
            p.unlink(missing_ok=True)
    return {**out, "removed": len(gone), "mb": round(size / 1048576, 1)}


if __name__ == "__main__":
    print("sweep:", run("dry" in sys.argv[1:]))
