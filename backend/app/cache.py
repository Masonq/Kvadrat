"""Shared counters and short-lived answers. Redis when it runs, the memory of the process when it does not."""
from __future__ import annotations

import json
import logging
import secrets
import time

from .config import env

log = logging.getLogger("cache")
URL = env("REDIS_URL")
P = "kvart:"
_st: dict = {"c": None, "retry": 0.0}
hits: dict[str, list[float]] = {}
kept: dict[str, tuple[float, str]] = {}


def redis():
    if not URL or time.time() < _st["retry"]:
        return None
    if _st["c"] is None:
        try:
            import redis as lib
            c = lib.Redis.from_url(URL, socket_timeout=0.5, socket_connect_timeout=0.5, decode_responses=True)
            c.ping()
            _st["c"] = c
        except Exception as e:
            _broken(e)
    return _st["c"]


def _broken(e: Exception):
    log.warning("redis is off, using memory: %s", str(e)[:120])
    _st.update(c=None, retry=time.time() + 60)


def allow(key: str, n: int, seconds: int) -> bool:
    """At most n calls per sliding window."""
    t = time.time()
    c = redis()
    if c:
        try:
            k = P + "hit:" + key
            p = c.pipeline()
            p.zremrangebyscore(k, 0, t - seconds)
            p.zcard(k)
            if p.execute()[1] >= n:
                return False
            p = c.pipeline()
            p.zadd(k, {f"{t}:{secrets.token_hex(3)}": t})
            p.expire(k, seconds)
            p.execute()
            return True
        except Exception as e:
            _broken(e)
    if len(hits) > 20000:
        hits.clear()
    h = [x for x in hits.get(key, []) if t - x < seconds]
    if len(h) >= n:
        return False
    hits[key] = h + [t]
    return True


def get(key: str):
    c = redis()
    if c:
        try:
            v = c.get(P + key)
            return json.loads(v) if v else None
        except Exception as e:
            _broken(e)
    v = kept.get(key)
    return json.loads(v[1]) if v and v[0] > time.time() else None


def put(key: str, value, seconds: int):
    raw = json.dumps(value)
    c = redis()
    if c:
        try:
            c.set(P + key, raw, ex=seconds)
            return
        except Exception as e:
            _broken(e)
    if len(kept) > 500:
        kept.clear()
    kept[key] = (time.time() + seconds, raw)
