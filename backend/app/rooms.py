"""What is on a photo: a room or a kitchen, a bathroom, or something else (the house outside, a balcony, a door).

A small free classifier (EfficientNet-Lite0 by Google, Apache 2.0, assets/rooms.tflite, ~10 ms per photo, no network).
It knows a thousand everyday things, not rooms, so the answer is put together from the furniture it sees.
Without the library the site works as before: the photos just stay without this mark."""
from __future__ import annotations

import logging
import threading
import zipfile

from PIL import Image, ImageOps

from .config import ROOT

log = logging.getLogger("rooms")
MODEL = ROOT / "backend" / "assets" / "rooms.tflite"
ROOM = {"studio couch", "home theater", "entertainment center", "four-poster", "window shade", "dining table", "desk", "television", "shoji", "wardrobe",
        "theater curtain", "table lamp", "lampshade", "bookcase", "china cabinet", "chiffonier", "quilt", "pillow", "rocking chair", "folding chair", "fire screen",
        "library", "pool table", "restaurant", "stove", "microwave", "refrigerator", "dishwasher", "plate rack", "toaster", "espresso maker", "wall clock",
        "desktop computer", "monitor", "screen", "crib", "upright", "grand piano", "vase", "space heater", "sliding door"}
BATH = {"bathtub", "tub", "toilet seat", "washbasin", "shower curtain", "medicine chest", "soap dispenser", "washer", "toilet tissue", "bath towel"}
OUT = {"patio", "lakeside", "boathouse", "palace", "monastery", "church", "prison", "castle", "mobile home", "recreational vehicle", "street sign", "traffic light",
       "cinema", "bookshop", "picket fence", "park bench", "greenhouse", "barn", "balcony", "parking meter", "cab", "minivan", "passenger car", "beach wagon", "pot"}
_own = threading.local()      # an interpreter serves one thread


def _net():
    if not hasattr(_own, "net"):
        from ai_edge_litert.interpreter import Interpreter
        with zipfile.ZipFile(MODEL) as z:
            names = z.read("labels_without_background.txt").decode().split("\n")
        net = Interpreter(str(MODEL), num_threads=1)
        net.allocate_tensors()
        _own.net = net, [n.strip() for n in names]
    return _own.net


def ready() -> bool:
    try:
        _net()
        return True
    except Exception as e:
        log.warning("photos are not told apart: %s", str(e)[:120])
        return False


def decide(p: dict[str, float]) -> str:
    """Shares of the things seen → room | bath | other."""
    room, bath, out = (sum(p.get(n, 0) for n in g) for g in (ROOM, BATH, OUT))
    if bath > 0.12 and bath > room * 0.4:
        return "bath"
    return "room" if room >= 0.3 and out < 0.12 and room > out * 3 else "other"


def look(im: Image.Image) -> str | None:
    try:
        import numpy as np
        net, names = _net()
        i, o = net.get_input_details()[0], net.get_output_details()[0]
        px = ImageOps.exif_transpose(im).convert("RGB").resize((224, 224), Image.BILINEAR)
        net.set_tensor(i["index"], np.asarray(px, dtype=np.uint8)[None])
        net.invoke()
        out = net.get_tensor(o["index"])[0]
        return decide({names[k]: int(out[k]) * o["quantization"][0] for k in out.argsort()[-40:]})
    except Exception:
        return None
