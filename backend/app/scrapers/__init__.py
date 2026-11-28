import logging
import time

import httpx

from ..config import USER_AGENT

log = logging.getLogger("scrape")


class Http:
    def __init__(self, delay: float = 0.35):
        self.delay = delay
        self._last = 0.0
        self.c = httpx.Client(timeout=25, follow_redirects=True,
                              headers={"User-Agent": USER_AGENT, "Accept-Language": "sr,en;q=0.8,ru;q=0.6"})

    def _wait(self):
        dt = time.monotonic() - self._last
        if dt < self.delay:
            time.sleep(self.delay - dt)
        self._last = time.monotonic()

    def get(self, url: str, **kw) -> httpx.Response | None:
        return self._req("GET", url, **kw)

    def post(self, url: str, **kw) -> httpx.Response | None:
        return self._req("POST", url, **kw)

    def _req(self, method, url, **kw):
        for attempt in range(3):
            self._wait()
            try:
                r = self.c.request(method, url, **kw)
                if r.status_code in (429, 502, 503, 504):
                    time.sleep(3 * (attempt + 1))
                    continue
                return r
            except httpx.HTTPError as e:
                log.warning("%s %s: %s", method, url, e)
                time.sleep(2 * (attempt + 1))
        return None
