"""LLM helpers via OpenRouter: structured parsing of free-text posts and translation."""
from __future__ import annotations

import json
import logging
import re

import httpx

from .config import AI_MODEL, OPENROUTER_API_KEY

log = logging.getLogger("ai")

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
    return bool(OPENROUTER_API_KEY)


def _chat(messages: list[dict], max_tokens: int = 900, json_mode: bool = False) -> str | None:
    if not OPENROUTER_API_KEY:
        return None
    body = {"model": AI_MODEL, "messages": messages, "max_tokens": max_tokens, "temperature": 0}
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    try:
        r = httpx.post(
            "https://openrouter.ai/api/v1/chat/completions",
            headers={"Authorization": f"Bearer {OPENROUTER_API_KEY}", "X-Title": "Kvadrat"},
            json=body, timeout=60,
        )
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]
    except Exception as e:  # network / quota — caller falls back to rules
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


def translate(title: str, description: str, target: str) -> dict | None:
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
