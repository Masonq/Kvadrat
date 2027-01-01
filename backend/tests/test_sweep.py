"""Nightly cleaning of photos."""
import os
import time
from datetime import timedelta

import pytest

if not os.environ.get("TEST_DATABASE_URL"):
    pytest.skip("no TEST_DATABASE_URL", allow_module_level=True)

from app import scrape, sweep  # noqa: E402
from app.db import session_scope  # noqa: E402
from app.models import Listing, User, now  # noqa: E402


def test_sweep(tmp_path, monkeypatch):
    scrape.init_db()
    monkeypatch.setattr(sweep, "MEDIA", tmp_path)
    week, draft = time.time() - 31 * 86400, time.time() - 20 * 86400

    def f(d, ch, n=20, old=True):
        p = tmp_path / d / (ch * n + ".webp")
        p.parent.mkdir(exist_ok=True)
        p.write_bytes(b"x")
        if old:
            os.utime(p, (week, week))
        return p
    u = lambda p: f"/media/{p.parent.name}/{p.name}"  # noqa: E731
    a1, a2, b1, b2, c1, c2 = (f("tg", x) for x in "012345")
    face, lost, new, form = f("u", "a", 24), f("u", "b", 24), f("u", "c", 24, old=False), f("u", "d", 24)
    os.utime(form, (draft, draft))
    ids = []
    with session_scope() as s:
        for k, (ph, act, days) in enumerate((([a1, a2], False, 120), ([b1, b2], False, 40), ([c1, c2], True, 120))):
            x = Listing(source="tg", source_id=f"sweep/{k}", url="https://t.me/x", deal="rent", city="beograd", photos=[u(p) for p in ph],
                        photo_qa=[{"u": u(p), "s": 1} for p in ph], active=act, posted_at=now() - timedelta(days=days))
            s.add(x)
            s.flush()
            ids.append(x.id)
        w = User(name="sweep", avatar=u(face))
        s.add(w)
        s.flush()
        uid = w.id
    try:
        assert sweep.run(dry=True)["removed"] == 1 and lost.exists()
        r = sweep.run()
        assert r["thinned"] == 1 and r["removed"] == 2
        assert a1.exists() and not a2.exists() and not lost.exists()
        assert all(p.exists() for p in (b1, b2, c1, c2, face, new, form))
        with session_scope() as s:
            x = s.get(Listing, ids[0])
            assert x.photos == [u(a1)] and [p["u"] for p in x.photo_qa] == [u(a1)]
        for i in range(300):                      # most of the files unknown: looks like a fault, nothing goes
            p = tmp_path / "u" / f"{i:024x}.webp"
            p.write_bytes(b"x")
            os.utime(p, (week, week))
        r = sweep.run()
        assert r["removed"] == 0 and "stopped" in r and len(list((tmp_path / "u").iterdir())) >= 300
    finally:
        with session_scope() as s:
            for i in ids:
                s.delete(s.get(Listing, i))
            s.delete(s.get(User, uid))
