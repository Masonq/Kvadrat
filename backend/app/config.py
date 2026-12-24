import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")


def env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


DATABASE_URL = env("DATABASE_URL", "postgresql+psycopg://kvart:kvart@localhost/kvart")
BOT_TOKEN = env("BOT_TOKEN")
BOT_USERNAME = env("BOT_USERNAME").lstrip("@")
SITE_URL = env("SITE_URL", "http://localhost:5173").rstrip("/")
OPENROUTER_API_KEY = env("OPENROUTER_API_KEY")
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
