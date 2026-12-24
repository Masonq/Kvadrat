import json
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")


def env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


# keys the owner enters in the admin («Подключения»); they win over .env and work without a restart
KEYS_FILE = Path(env("KEYS_FILE") or ROOT / ".keys.json")
_keys: dict = {"m": -1.0, "d": {}}


def key(name: str, default: str = "") -> str:
    try:
        m = KEYS_FILE.stat().st_mtime_ns
        if m != _keys["m"]:
            _keys.update(m=m, d=json.loads(KEYS_FILE.read_text()))
    except (OSError, ValueError):
        _keys.update(m=-1.0, d={})
    return str(_keys["d"].get(name) or env(name, default)).strip()


def save_keys(new: dict[str, str]):
    """An empty value removes the key. The file is readable by the server only."""
    key("")
    d = {k: v for k, v in {**_keys["d"], **new}.items() if v}
    tmp = KEYS_FILE.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(d, f, ensure_ascii=False)
    os.replace(tmp, KEYS_FILE)
    _keys["m"] = -1.0


def bot_name() -> str:
    return key("BOT_USERNAME").lstrip("@") if key("BOT_TOKEN") else ""


DATABASE_URL = env("DATABASE_URL", "postgresql+psycopg://kvart:kvart@localhost/kvart")
SITE_URL = env("SITE_URL", "http://localhost:5173").rstrip("/")
AI_MODEL = env("AI_MODEL", "google/gemini-2.5-flash")
ADMIN_TG_IDS = {int(x) for x in env("ADMIN_TG_IDS").replace(" ", "").split(",") if x.isdigit()}
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)
ADMIN_CODE = env("ADMIN_CODE")
REPORTS_DIR = ROOT / "reports"

CITIES = {"beograd": "Beograd", "novi-sad": "Novi Sad"}
DEALS = ("sale", "rent", "daily")
