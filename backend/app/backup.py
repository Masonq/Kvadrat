"""Copies of the database and photos.   python -m app.backup [before-deploy]   python -m app.backup restore <file>"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy.engine import make_url

from . import storage
from .config import DATABASE_URL, ROOT, env

DIR = Path(env("BACKUP_DIR") or ROOT / "backups")
MEDIA = ROOT / "media" / "u"
SENT = "sent-photos.txt"
DAYS, WEEKS = 14, 8


def _pg(url: str = DATABASE_URL) -> tuple[list[str], dict]:
    u = make_url(url)
    return (["-h", u.host or "localhost", "-p", str(u.port or 5432), "-U", u.username or "kvart", "-d", u.database or "kvart"],
            {**os.environ, "PGPASSWORD": u.password or ""})


def files() -> list[Path]:
    return sorted(DIR.glob("kvart-*.dump"), reverse=True) if DIR.exists() else []


def _when(p: Path) -> datetime:
    return datetime.strptime(p.stem[6:19], "%Y%m%d-%H%M")


def outdated(all_: list[Path], t: datetime) -> list[Path]:
    """Everything of the last two weeks stays, then one copy a week for two months. The newest always stays."""
    week, drop = set(), []
    for p in all_[1:]:
        age, w = t - _when(p), _when(p).isocalendar()[:2]
        if age <= timedelta(days=DAYS):
            continue
        if age <= timedelta(weeks=WEEKS) and w not in week:
            week.add(w)
            continue
        drop.append(p)
    tagged = [p for p in all_ if len(p.stem) > 19]      # made before updates: the last five are enough
    return list(dict.fromkeys(drop + [p for p in tagged[5:] if p != all_[0]]))


def run(tag: str = "") -> dict:
    DIR.mkdir(parents=True, exist_ok=True)
    os.chmod(DIR, 0o700)
    if shutil.disk_usage(DIR).free < 1 << 30:
        raise RuntimeError("На сервере осталось меньше 1 ГБ места")
    f = DIR / f"kvart-{datetime.now():%Y%m%d-%H%M}{'-' + tag if tag else ''}.dump"
    tmp = f.with_suffix(".part")
    args, e = _pg()
    try:
        old = os.umask(0o077)
        try:
            subprocess.run(["pg_dump", *args, "-Fc", "--no-owner", "-f", str(tmp)], env=e, check=True, capture_output=True, timeout=1800)
        finally:
            os.umask(old)
        # a copy that cannot be read is not a copy
        toc = subprocess.run(["pg_restore", "--list", str(tmp)], check=True, capture_output=True, text=True, timeout=300).stdout
        if "TABLE DATA public listings" not in toc:
            raise RuntimeError("Копия получилась неполной")
        tmp.replace(f)
    except subprocess.CalledProcessError as x:
        raise RuntimeError((x.stderr or b"").decode()[-200:] if isinstance(x.stderr, bytes) else str(x.stderr)[-200:]) from None
    finally:
        tmp.unlink(missing_ok=True)
    out = {"file": f.name, "size": f.stat().st_size, "outside": False, "photos": 0}
    if storage.ready() and not tag:
        storage.put("db/" + f.name, f)
        out["outside"] = True
        out["photos"] = _photos()
    for p in outdated(files(), datetime.now()):
        p.unlink(missing_ok=True)
        if storage.ready():
            storage.delete("db/" + p.name)
    return out


def _photos() -> int:
    """Uploaded photos never change, so each one is sent once."""
    log = DIR / SENT
    have = set(log.read_text().split()) if log.exists() else set()
    n = 0
    for p in sorted(MEDIA.glob("*.webp")) if MEDIA.exists() else []:
        if p.name in have:
            continue
        storage.put("photos/" + p.name, p)
        with log.open("a") as f:
            f.write(p.name + "\n")
        n += 1
    return n


def restore(name: str):
    f = Path(name) if "/" in name else DIR / name
    args, e = _pg()
    subprocess.run(["pg_restore", *args, "--clean", "--if-exists", "--no-owner", "--single-transaction", str(f)], env=e, check=True)
    print("restored from", f.name)


def status() -> dict:
    l = files()
    return {"n": len(l), "at": datetime.fromtimestamp(l[0].stat().st_mtime).astimezone().isoformat() if l else None, "size": l[0].stat().st_size if l else 0,
            "outside": storage.ready()}


def main():
    a = sys.argv[1:]
    if a[:1] == ["restore"]:
        return restore(a[1] if len(a) > 1 else files()[0].name)
    err, out = None, {}
    try:
        out = run(a[0] if a else "")
        print("backup:", out)
    except Exception as x:
        err = str(x)[:300]
        print("backup FAILED:", err)
    rep = ROOT / "reports"
    rep.mkdir(exist_ok=True)
    (rep / "backup.json").write_text(json.dumps({"at": datetime.now().isoformat(), "error": err, **out}, ensure_ascii=False))
    if err:
        from . import api  # noqa: F401
        from .engage import notify_admins
        from .kvart import tell_admins
        tell_admins("Резервная копия не сделана", err, "/admin?t=con")
        notify_admins("Kvart: резервная копия не сделана\n" + err.replace("<", "&lt;"))
        sys.exit(1)


if __name__ == "__main__":
    main()
