"""LLM helpers via OpenRouter: structured parsing of free-text posts and translation."""
from __future__ import annotations

import json
import logging
import re

import httpx

from .config import AI_MODEL, key

log = logging.getLogger("ai")

# last provider outcome, shown in /admin so a dead key or empty balance is visible at a glance
STATUS: dict = {"openrouter": None, "google": None, "mymemory": None}

PARSE_PROMPT = """You extract apartment listing facts from a Telegram post (Serbia: Belgrade / Novi Sad).
Return ONLY a JSON object with keys:
kind: "offer" (someone offers an apartment for sale/rent) | "request" (someone searches) | "other" (not an apartment: room in shared flat, house, office, car, services, ads, news),
deal: "sale" | "rent" (long-term, monthly) | "daily" (per night / short-term) | null,
city: "beograd" | "novi-sad" | "other" | null,
district: municipality/neighbourhood as written in Serbian Latin (e.g. "Vračar", "Novi Beograd", "Dorćol", "Liman") or null,
address: street if given else null,
price: number in EUR (monthly rent, nightly price or total sale price) or null,
m2: number or null,
rooms: Serbian structure number: 0.5 garsonjera/studio, 1, 1.5, 2 (one bedroom), 2.5, 3 (two bedrooms), 3.5, 4 (three+ bedrooms) or null,
floor: integer (0 = ground) or null, total_floors: integer or null,
furnished: "yes" | "semi" | "no" | null,
pets: true | false | null, elevator: true|false|null, parking: true|false|null, terrace: true|false|null, ac: true|false|null,
deposit: number in EUR or null,
advertiser: "owner" | "agency" | null,
title: short Serbian Latin title like "Dvosoban stan, 55 m², Vračar",
lang: language of the post: "ru" | "sr" | "en".
Use null when unknown. Never invent values."""


def enabled() -> bool:
    return bool(key("OPENROUTER_API_KEY"))


def _chat(messages: list[dict], max_tokens: int = 900, json_mode: bool = False) -> str | None:
    if not key("OPENROUTER_API_KEY"):
        return None
    body = {"model": AI_MODEL, "messages": messages, "max_tokens": max_tokens, "temperature": 0}
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    try:
        r = httpx.post(
            "https://openrouter.ai/api/v1/chat/completions",
            headers={"Authorization": "Bearer " + key("OPENROUTER_API_KEY"), "X-Title": "Kvart"},
            json=body, timeout=60,
        )
        if r.status_code != 200:
            STATUS["openrouter"] = {"ok": False, "code": r.status_code, "msg": r.text[:200]}
            log.warning("openrouter %s: %s", r.status_code, r.text[:200])
            return None
        STATUS["openrouter"] = {"ok": True}
        return r.json()["choices"][0]["message"]["content"]
    except Exception as e:  # network / quota — caller falls back to rules
        STATUS["openrouter"] = {"ok": False, "code": 0, "msg": str(e)[:200]}
        log.warning("openrouter failed: %s", e)
        return None


def _json(text: str | None) -> dict | None:
    if not text:
        return None
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except json.JSONDecodeError:
        return None


def parse_post(text: str) -> dict | None:
    out = _json(_chat([{"role": "system", "content": PARSE_PROMPT},
                       {"role": "user", "content": text[:3500]}], json_mode=True))
    return out


LANG_NAMES = {"ru": "Russian", "en": "English", "sr": "Serbian (Latin script)"}


def _chunks(text: str, n: int = 1800) -> list[str]:
    """Split on paragraph / sentence borders so each request stays small."""
    out, cur = [], ""
    for part in re.split(r"(\n+|(?<=[.!?])\s+)", text):
        if len(cur) + len(part) > n and cur:
            out.append(cur)
            cur = ""
        cur += part
    if cur:
        out.append(cur)
    return out


def _google(text: str, target: str) -> str | None:
    """Free Google Translate web endpoint (no key). Good quality for sr/ru/en."""
    if not text.strip():
        return text
    res = []
    try:
        for c in _chunks(text):
            r = httpx.get("https://translate.googleapis.com/translate_a/single",
                          params={"client": "gtx", "sl": "auto", "tl": target, "dt": "t", "q": c},
                          headers={"User-Agent": "Mozilla/5.0"}, timeout=20, follow_redirects=False)
            if r.status_code != 200:
                STATUS["google"] = {"ok": False, "code": r.status_code}
                return None
            res.append("".join(seg[0] for seg in r.json()[0] if seg and seg[0]))
        STATUS["google"] = {"ok": True}
        return "".join(res)
    except Exception as e:
        STATUS["google"] = {"ok": False, "code": 0, "msg": str(e)[:200]}
        return None


def _mymemory(text: str, target: str, source: str) -> str | None:
    """Last resort: MyMemory free API (daily character quota)."""
    if not text.strip():
        return text
    res = []
    try:
        for c in _chunks(text, 480):
            r = httpx.get("https://api.mymemory.translated.net/get",
                          params={"q": c, "langpair": f"{source}|{target}", "de": "kvart.rs@gmail.com"}, timeout=20)
            j = r.json()
            if r.status_code != 200 or int(j.get("responseStatus") or 0) != 200:
                STATUS["mymemory"] = {"ok": False, "code": j.get("responseStatus"), "msg": str(j.get("responseDetails"))[:200]}
                return None
            res.append(j["responseData"]["translatedText"])
        STATUS["mymemory"] = {"ok": True}
        return " ".join(res)
    except Exception as e:
        STATUS["mymemory"] = {"ok": False, "code": 0, "msg": str(e)[:200]}
        return None


def translate(title: str, description: str, target: str, source: str = "sr") -> dict | None:
    """OpenRouter (best, keeps tone) → Google (free) → MyMemory (free, small quota)."""
    out = _translate_llm(title, description, target)
    if out:
        return out
    desc = (description or "")[:6000]
    for fn in (lambda t: _google(t, target), lambda t: _mymemory(t, target, source if source != target else "sr")):
        d = fn(desc)
        if d:
            tt = fn(title) if title else title
            return {"title": tt or title, "description": d}
    return None


def _translate_llm(title: str, description: str, target: str) -> dict | None:
    prompt = (
        f"Translate this apartment listing into {LANG_NAMES[target]}. Keep numbers, prices, street names. "
        'Return ONLY JSON {"title": "...", "description": "..."}.'
    )
    out = _json(_chat([{"role": "system", "content": prompt},
                       {"role": "user", "content": json.dumps({"title": title or "", "description": (description or "")[:4000]},
                                                              ensure_ascii=False)}],
                      max_tokens=2500, json_mode=True))
    if out and isinstance(out.get("description"), str):
        return {"title": out.get("title") or title, "description": out["description"]}
    return None


def key_info() -> dict:
    """Balance / limits of the OpenRouter key (for /admin)."""
    if not key("OPENROUTER_API_KEY"):
        return {"key": False}
    try:
        r = httpx.get("https://openrouter.ai/api/v1/key", headers={"Authorization": "Bearer " + key("OPENROUTER_API_KEY")}, timeout=10)
        d = r.json().get("data", {}) if r.status_code == 200 else {}
        return {"key": True, "http": r.status_code, "usage": d.get("usage"), "limit": d.get("limit"),
                "limit_remaining": d.get("limit_remaining"), "free_tier": d.get("is_free_tier"), "model": AI_MODEL}
    except Exception as e:
        return {"key": True, "error": str(e)[:200]}
