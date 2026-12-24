"""Texts the server writes itself (notices, letters, guides) in the language of the person. The Russian text is the key."""
from __future__ import annotations

import json
from pathlib import Path

_T: dict[str, dict[str, str]] = json.loads((Path(__file__).parent / "say.json").read_text())


def say(lang: str | None, text: str, *a) -> str:
    t = _T.get(lang or "ru", {}).get(text, text)
    return t.format(*(say(lang, x) if isinstance(x, str) else x for x in a)) if a else t


def deep(lang: str | None, v):
    return say(lang, v) if isinstance(v, str) else [deep(lang, x) for x in v] if isinstance(v, list) else {k: deep(lang, x) for k, x in v.items()} if isinstance(v, dict) else v
