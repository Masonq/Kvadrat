"""District boundaries for the filter map.

Real outlines come from OpenStreetMap via Nominatim (one request per district, 1 req/s, as the
usage policy asks). Where OSM has no polygon for a neighbourhood (some Novi Sad areas are only
points), the district gets an approximate cell: a Voronoi cell around its centre, clipped to the
city and to the real polygons, so the map still shows a clean partition. Such features carry
"approx": true.

Run:  python -m app.boundaries [--force]
Writes data/districts.json = {"beograd": FeatureCollection, "novi-sad": FeatureCollection}
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import httpx
from shapely.geometry import MultiPoint, Point, mapping, shape
from shapely.ops import unary_union, voronoi_diagram

from .geo import DISTRICTS

OUT = Path(__file__).resolve().parent.parent / "data" / "districts.json"
UA = {"User-Agent": "Kvadrat/1.0 (apartment search for Serbia; https://github.com/Masonq/Kvadrat)"}
NOMINATIM = "https://nominatim.openstreetmap.org/search"
CITY_Q = {"beograd": "Beograd", "novi-sad": "Novi Sad"}


def _queries(city: str, name: str) -> list[str]:
    c = CITY_Q[city]
    if city == "beograd":
        return [f"Gradska opština {name}, {c}", f"{name}, {c}"]
    if name == "Petrovaradin":
        return ["Gradska opština Petrovaradin", f"{name}, {c}"]
    return [f"{name}, {c}", f"{name}, Grad {c}"]


def _fetch(client: httpx.Client, q: str, near: tuple[float, float]):
    r = client.get(NOMINATIM, params={"q": q, "format": "jsonv2", "polygon_geojson": 1, "polygon_threshold": 0.0003,
                                      "limit": 5, "countrycodes": "rs", "accept-language": "sr-Latn"})
    time.sleep(1.1)
    r.raise_for_status()
    best = None
    label = None
    for it in r.json():
        g = it.get("geojson") or {}
        if g.get("type") not in ("Polygon", "MultiPolygon"):
            continue
        poly = shape(g)
        if not poly.is_valid:
            poly = poly.buffer(0)
        # must actually contain (or be very close to) our district centre, prefer the smallest such area
        if poly.distance(Point(near[1], near[0])) > 0.01:
            continue
        if best is None or poly.area < best.area:
            best = poly
            # Nominatim's lat/lon is the OSM label/admin-centre point — where maps print the name
            label = (float(it["lon"]), float(it["lat"]))
    return (best, label) if best is not None else None


def build_city(client: httpx.Client | None, city: str) -> dict:
    items = DISTRICTS[city]
    real: dict[str, object] = {}
    labels: dict[str, tuple[float, float]] = {}
    if client is not None:
        for name, (lat, lng, _aliases) in items.items():
            for q in _queries(city, name):
                try:
                    p = _fetch(client, q, (lat, lng))
                except Exception as e:  # network hiccup: fall back to approx for this one
                    print(f"  ! {city}/{name}: {e}")
                    p = None
                if p is not None:
                    real[name], labels[name] = p
                    break
            print(f"  {city}/{name}: {'osm' if name in real else 'approx'}")

    # clip area for approximate cells: union of real polygons' hull, or a disc around the centres
    pts = {n: Point(v[1], v[0]) for n, v in items.items()}
    hull = MultiPoint(list(pts.values())).convex_hull.buffer(0.02)
    taken = unary_union(list(real.values())) if real else None
    missing = [n for n in items if n not in real]
    cells = {}
    if missing:
        vor = voronoi_diagram(MultiPoint([pts[n] for n in items]), envelope=hull.buffer(0.05))
        for n in missing:
            cell = next((c for c in vor.geoms if c.contains(pts[n])), None)
            if cell is None:
                cell = pts[n].buffer(0.008)
            cell = cell.intersection(hull)
            if taken is not None:
                cell = cell.difference(taken)
            cells[n] = cell

    feats = []
    for n, (lat, lng, _a) in items.items():
        g = real.get(n) or cells.get(n)
        if g is None or g.is_empty:
            continue
        g = g.simplify(0.0002, preserve_topology=True)
        lab = labels.get(n) if n in real else (lng, lat)
        if n in real and (lab is None or not g.buffer(0.002).contains(Point(lab))):
            # fall back to the visual centre of the shape (pole of inaccessibility), never outside it
            from shapely.ops import polylabel
            try:
                pl = polylabel(max(getattr(g, "geoms", [g]), key=lambda x: x.area), tolerance=0.0005)
                lab = (pl.x, pl.y)
            except Exception:
                lab = (lng, lat)
        feats.append({"type": "Feature", "properties": {"name": n, "approx": n not in real, "lat": lat, "lng": lng,
                                                        "label": [round(lab[0], 5), round(lab[1], 5)]},
                      "geometry": mapping(g)})
    return {"type": "FeatureCollection", "features": feats}


def main(force: bool = False, offline: bool = False) -> dict:
    if OUT.exists() and not force:
        data = json.loads(OUT.read_text())
        osm = sum(not f["properties"]["approx"] for v in data.values() for f in v["features"])
        has_labels = all("label" in f["properties"] for v in data.values() for f in v["features"])
        if (osm and has_labels) or offline:  # a file built without network (all approximate) is rebuilt once the network is there
            print("districts: cached", {c: len(v["features"]) for c, v in data.items()}, "osm:", osm)
            return data
    OUT.parent.mkdir(parents=True, exist_ok=True)
    data = {}
    client = None if offline else httpx.Client(headers=UA, timeout=25, follow_redirects=True)
    try:
        for city in DISTRICTS:
            data[city] = build_city(client, city)
    finally:
        if client:
            client.close()
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    stats = {c: {"osm": sum(not f["properties"]["approx"] for f in v["features"]), "approx": sum(f["properties"]["approx"] for f in v["features"])} for c, v in data.items()}
    print("districts:", stats)
    return data


if __name__ == "__main__":
    main(force="--force" in sys.argv, offline="--offline" in sys.argv)
