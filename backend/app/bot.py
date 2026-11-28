"""Telegram bot (long polling): welcome + WebApp button, site sign-in confirmation."""
from __future__ import annotations

import logging
import time

from . import tgapi
from .api import upsert_user
from .config import BOT_TOKEN, SITE_URL
from .db import SessionLocal
from .i18n_bot import T
from .models import LoginCode

log = logging.getLogger("bot")


def lang_of(u: dict) -> str:
    lc = (u.get("language_code") or "sr")[:2]
    return "ru" if lc in ("ru", "uk", "be") else ("en" if lc == "en" else "sr")


def webapp_kb(lang: str, path: str = "/"):
    return {"inline_keyboard": [[{"text": T[lang]["start_btn"], "web_app": {"url": SITE_URL + path}}],
                                [{"text": T[lang]["searches"], "web_app": {"url": SITE_URL + "/profile"}}]]}


def handle(msg: dict):
    frm = msg.get("from") or {}
    chat = msg["chat"]["id"]
    text = (msg.get("text") or "").strip()
    if msg["chat"].get("type") != "private":
        return
    lang = lang_of(frm)
    db = SessionLocal()
    try:
        user = upsert_user(db, frm)
        lang = user.lang if user.lang in T else lang
        if text.startswith("/start login_"):
            code = text.split("login_", 1)[1].strip()
            lc = db.get(LoginCode, code)
            if lc and not lc.user_id:
                lc.user_id = user.id
                db.commit()
                tgapi.call("sendMessage", chat_id=chat, text=T[lang]["login_ok"], reply_markup=webapp_kb(lang))
            else:
                tgapi.call("sendMessage", chat_id=chat, text=T[lang]["login_bad"])
            return
        tgapi.call("sendMessage", chat_id=chat, text=T[lang]["welcome"], parse_mode="HTML", reply_markup=webapp_kb(lang))
    finally:
        db.close()


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    if not BOT_TOKEN:
        log.warning("BOT_TOKEN is empty — bot idle")
        while True:
            time.sleep(3600)
    me = tgapi.call("getMe") or {}
    log.info("bot @%s", (me.get("result") or {}).get("username"))
    tgapi.call("setChatMenuButton", menu_button={"type": "web_app", "text": "Kvadrat", "web_app": {"url": SITE_URL + "/"}})
    tgapi.call("deleteWebhook")
    offset = 0
    while True:
        r = tgapi.call("getUpdates", offset=offset, timeout=30, allowed_updates=["message"])
        if not r or not r.get("ok"):
            time.sleep(3)
            continue
        for upd in r["result"]:
            offset = upd["update_id"] + 1
            if "message" in upd:
                try:
                    handle(upd["message"])
                except Exception:
                    log.exception("update failed")


if __name__ == "__main__":
    main()
