"""Minimal Telegram Bot API client."""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
from urllib.parse import parse_qsl

import httpx

from .config import key

log = logging.getLogger("tg")


def call(method: str, **params):
    if not key("BOT_TOKEN"):
        return None
    try:
        r = httpx.post(f"https://api.telegram.org/bot{key('BOT_TOKEN')}/{method}", json=params, timeout=40)
        data = r.json()
        if not data.get("ok"):
            if data.get("error_code") == 429:
                time.sleep(int((data.get("parameters") or {}).get("retry_after", 3)))
                return call(method, **params)
            log.warning("%s failed: %s", method, data)
        return data
    except Exception as e:
        log.warning("%s error: %s", method, e)
        return None


def verify_init_data(init_data: str, max_age: int = 86400 * 7) -> dict | None:
    """Validate Telegram WebApp initData; returns the user dict."""
    if not key("BOT_TOKEN") or not init_data:
        return None
    pairs = dict(parse_qsl(init_data, keep_blank_values=True))
    received = pairs.pop("hash", None)
    if not received:
        return None
    check = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", key("BOT_TOKEN").encode(), hashlib.sha256).digest()
    calc = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calc, received):
        return None
    if max_age and int(pairs.get("auth_date", "0")) < time.time() - max_age:
        return None
    try:
        return json.loads(pairs.get("user", "{}"))
    except json.JSONDecodeError:
        return None
