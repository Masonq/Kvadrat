"""Any S3-compatible storage (Backblaze, Cloudflare R2, Selectel…): copies of the database and of people's photos live outside the server."""
from __future__ import annotations

import hashlib
import hmac
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote, urlsplit

import httpx

from .config import key

NAMES = ("S3_ENDPOINT", "S3_BUCKET", "S3_KEY", "S3_SECRET")


def ready() -> bool:
    return all(key(n) for n in NAMES)


def _request(method: str, name: str, body=b"", digest: str | None = None, size: int | None = None, timeout: float = 60) -> httpx.Response:
    """AWS signature v4, path-style address."""
    base = key("S3_ENDPOINT").rstrip("/")
    base = base if "://" in base else "https://" + base
    region = key("S3_REGION") or "auto"
    host = urlsplit(base).netloc
    path = "/" + quote(f"{key('S3_BUCKET')}/{name}", safe="/-_.~")
    t = datetime.now(timezone.utc)
    stamp, day = t.strftime("%Y%m%dT%H%M%SZ"), t.strftime("%Y%m%d")
    digest = digest or hashlib.sha256(body).hexdigest()
    head = {"host": host, "x-amz-content-sha256": digest, "x-amz-date": stamp}
    signed = ";".join(head)
    canon = "\n".join([method, path, "", *(f"{k}:{v}" for k, v in head.items()), "", signed, digest])
    scope = f"{day}/{region}/s3/aws4_request"
    text = "\n".join(["AWS4-HMAC-SHA256", stamp, scope, hashlib.sha256(canon.encode()).hexdigest()])
    k = ("AWS4" + key("S3_SECRET")).encode()
    for part in (day, region, "s3", "aws4_request"):
        k = hmac.new(k, part.encode(), hashlib.sha256).digest()
    sig = hmac.new(k, text.encode(), hashlib.sha256).hexdigest()
    head["authorization"] = f"AWS4-HMAC-SHA256 Credential={key('S3_KEY')}/{scope}, SignedHeaders={signed}, Signature={sig}"
    if size is not None:
        head["content-length"] = str(size)
    return httpx.request(method, base + path, headers=head, content=body, timeout=timeout)


def put(name: str, file: Path):
    h = hashlib.sha256()
    with file.open("rb") as f:
        while b := f.read(1 << 20):
            h.update(b)
    with file.open("rb") as f:
        _ok(_request("PUT", name, f, h.hexdigest(), file.stat().st_size, 900))


def get(name: str) -> bytes | None:
    r = _request("GET", name)
    return r.content if r.status_code == 200 else None


def delete(name: str):
    _request("DELETE", name)


def _ok(r: httpx.Response):
    if r.status_code >= 300:
        raise RuntimeError(f"storage {r.status_code}: {r.text[:200]}")


def check() -> str | None:
    try:
        r = _request("PUT", "kvart-check.txt", b"ok")
        if r.status_code >= 300:
            return "Хранилище ответило отказом: проверьте ключи, имя корзины и регион"
        if get("kvart-check.txt") != b"ok":
            return "Файл записался, но не читается: дайте ключу право на чтение"
        delete("kvart-check.txt")
        return None
    except Exception:
        return "Адрес хранилища не отвечает"
