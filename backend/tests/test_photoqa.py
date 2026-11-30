import random

from PIL import Image, ImageDraw, ImageFilter

from app.models import Listing
from app.photoqa import analyze, finalize


def _photo(seed=1, w=1200, h=900):
    """Something with the statistics of a real photo: smooth light, many tones, texture."""
    random.seed(seed)
    base = Image.linear_gradient("L").resize((w, h)).convert("RGB")
    noise = Image.merge("RGB", [Image.effect_noise((w, h), 60) for _ in range(3)])
    im = Image.blend(base, noise, 0.45)
    d = ImageDraw.Draw(im)
    for _ in range(60):
        x, y = random.randrange(w), random.randrange(h)
        d.ellipse((x, y, x + 120, y + 90), fill=tuple(random.randrange(256) for _ in range(3)))
    return Image.blend(im, Image.merge("RGB", [Image.effect_noise((w, h), 50) for _ in range(3)]), 0.3)


def _plan(w=1200, h=900):
    im = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(im)
    for k in range(12):
        d.rectangle((60 + k * 60, 80, 400 + k * 40, 500), outline="black", width=4)
    return im


def test_kinds():
    assert analyze(_photo())["k"] == "photo"
    assert analyze(_plan())["k"] == "graphic"
    assert analyze(_photo(w=280, h=200))["k"] == "tiny"
    assert analyze(Image.new("RGB", (1200, 900), (8, 8, 8)))["k"] in ("graphic", "dark")


def test_cover_and_hide():
    x = Listing(id=1, source="4zida", photos=["plan", "a", "b"], raw={})
    x.photo_qa = [{"u": "plan", "s": 20, "k": "graphic", "h": "1"},
                  {"u": "a", "s": 95, "k": "photo", "h": "2"}, {"u": "b", "s": 90, "k": "photo", "h": "3"}]
    finalize(x, set())
    assert x.photos[0] == "a" and x.photos[-1] == "plan" and x.photo_ok
    y = Listing(id=2, source="4zida", photos=["banner"], raw={})
    y.photo_qa = [{"u": "banner", "s": 100, "k": "photo", "h": "9"}]
    finalize(y, set())
    assert y.photo_ok is False          # one picture is not enough


def test_download_failure_never_hides():
    x = Listing(id=3, source="tg", photos=["a", "b"], raw={})
    x.photo_qa = [{"u": "a", "s": 0, "k": "broken", "h": None}, {"u": "b", "s": 0, "k": "broken", "h": None}]
    finalize(x, set())
    assert x.photo_ok is None and x.photos == ["a", "b"]
