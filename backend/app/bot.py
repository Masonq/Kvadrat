"""Telegram bot (long polling): welcome + WebApp button, site sign-in confirmation."""
from __future__ import annotations

import logging
import time

from . import tgapi
from .api import is_mod, upsert_user
from .say import say
from urllib.parse import urlparse

from .config import SITE_URL, key

SITE_HOST = urlparse(SITE_URL).netloc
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
        if msg.get("successful_payment"):
            from . import promo
            if promo.paid(msg):
                tgapi.call("sendMessage", chat_id=chat, text=say(lang, "Спасибо! Продвижение включено"),
                           reply_markup={"inline_keyboard": [[{"text": say(lang, "Мои объявления"), "url": SITE_URL + "/my"}]]})
            return
        if text.startswith(("/paysupport", "/support")):
            tgapi.call("sendMessage", chat_id=chat, text=say(lang, "Вопрос об оплате? Опишите его одним сообщением и начните со слова «Оплата». Мы ответим и, если нужно, вернём звёзды."))
            return
        if text.lower().startswith(("оплата", "uplata", "payment")):
            from html import escape
            from .engage import notify_admins
            who = f"@{frm['username']}" if frm.get("username") else escape(frm.get("first_name") or "") + f" (id {frm['id']})"
            notify_admins(f"💬 <b>Вопрос об оплате</b> от {who}\n\n{escape(text[:1500])}")
            tgapi.call("sendMessage", chat_id=chat, text=say(lang, "Передали. Ответим вам в Telegram."))
            return
        if text.startswith("/start login_"):
            # explicit consent: the site never asks for a phone or a code — the user confirms here, in Telegram
            code = text.split("login_", 1)[1].strip()
            lc = db.get(LoginCode, code)
            if lc and not lc.user_id:
                kb = {"inline_keyboard": [[{"text": T[lang]["login_yes"], "callback_data": f"login:{code}"}],
                                          [{"text": T[lang]["login_no"], "callback_data": "login:no"}]]}
                tgapi.call("sendMessage", chat_id=chat, text=T[lang]["login_ask"].format(site=SITE_HOST), parse_mode="HTML", reply_markup=kb)
            else:
                tgapi.call("sendMessage", chat_id=chat, text=T[lang]["login_bad"])
            return
        tgapi.call("sendMessage", chat_id=chat, text=T[lang]["welcome"], parse_mode="HTML", reply_markup=webapp_kb(lang))
    finally:
        db.close()


def handle_cb(cb: dict):
    frm = cb.get("from") or {}
    data = cb.get("data") or ""
    msg = cb.get("message") or {}
    db = SessionLocal()
    try:
        user = upsert_user(db, frm)
        lang = user.lang if user.lang in T else lang_of(frm)
        if data.startswith("login:"):
            code = data.split(":", 1)[1]
            lc = db.get(LoginCode, code) if code != "no" else None
            if code == "no":
                text = T[lang]["login_cancel"]
            elif lc and not lc.user_id:
                lc.user_id = user.id
                db.commit()
                text = T[lang]["login_ok"]
            else:
                text = T[lang]["login_bad"]
            tgapi.call("answerCallbackQuery", callback_query_id=cb["id"])
            if msg:
                tgapi.call("editMessageText", chat_id=msg["chat"]["id"], message_id=msg["message_id"], text=text)
        elif data.startswith("mod:"):
            # one-tap moderation from the admin's Telegram
            from . import api  # noqa: F401
            from .accounts import moderate_listing
            from .config import ADMIN_TG_IDS
            from .models import Listing
            if user.tg_id not in ADMIN_TG_IDS and not is_mod(user):
                tgapi.call("answerCallbackQuery", callback_query_id=cb["id"], text="—")
                return
            _, act, lid = data.split(":")
            x = db.get(Listing, int(lid))
            done = bool(x) and moderate_listing(db, x, "approve" if act == "ok" else "reject")
            note = ("✅ Одобрено" if act == "ok" else "❌ Отклонено") if done else "Уже обработано"
            tgapi.call("answerCallbackQuery", callback_query_id=cb["id"], text=note)
            if msg:
                tgapi.call("editMessageText", chat_id=msg["chat"]["id"], message_id=msg["message_id"],
                           text=(msg.get("text") or "") + f"\n\n{note}")
    finally:
        db.close()


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    while not key("BOT_TOKEN"):      # the owner may add it in the admin at any moment
        time.sleep(20)
    token = key("BOT_TOKEN")
    me = tgapi.call("getMe") or {}
    log.info("bot @%s", (me.get("result") or {}).get("username"))
    tgapi.call("setChatMenuButton", menu_button={"type": "web_app", "text": "Kvart", "web_app": {"url": SITE_URL + "/"}})
    tgapi.call("deleteWebhook")
    offset = 0
    while key("BOT_TOKEN") == token:      # another token: systemd starts the bot again
        r = tgapi.call("getUpdates", offset=offset, timeout=30, allowed_updates=["message", "callback_query", "pre_checkout_query"])
        if not r or not r.get("ok"):
            time.sleep(3)
            continue
        for upd in r["result"]:
            offset = upd["update_id"] + 1
            try:
                if "message" in upd:
                    handle(upd["message"])
                elif "pre_checkout_query" in upd:
                    from . import promo
                    q = upd["pre_checkout_query"]
                    no = promo.check(q)
                    tgapi.call("answerPreCheckoutQuery", pre_checkout_query_id=q["id"], ok=not no, **({"error_message": no} if no else {}))
                elif "callback_query" in upd:
                    handle_cb(upd["callback_query"])
            except Exception:
                log.exception("update failed")


if __name__ == "__main__":
    main()
