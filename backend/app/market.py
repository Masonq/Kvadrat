"""Is the price normal? Compared with flats of a similar size in the same district."""
from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Listing

MIN = 8


def bench(db: Session, x: Listing) -> dict | None:
    if x.deal not in ("rent", "sale") or not (x.price and x.m2 and x.district):
        return None
    L = Listing
    base = [L.city == x.city, L.deal == x.deal, L.district == x.district, L.active.is_(True), L.is_canonical.is_(True), L.hidden_reason.is_(None),
            L.price.is_not(None), L.id != x.id]
    if x.group_id:      # the same flat on another site is not a neighbour
        base.append(L.group_id.is_distinct_from(x.group_id))
    size = L.m2.between(x.m2 * 0.75, x.m2 * 1.33)
    tries = ([[size, L.rooms.between(x.rooms - 0.5, x.rooms + 0.5)]] if x.rooms is not None else []) + [[size]]
    for w in tries:
        q = [func.percentile_cont(p).within_group(L.price) for p in (0.25, 0.5, 0.75)]
        lo, mid, hi, n = db.execute(select(*q, func.count()).where(*base, *w)).one()
        if n >= MIN and mid:
            d = round((x.price / mid - 1) * 100)
            # inside the usual half of the flats the price is normal, whatever the percent says
            v = "ok" if lo <= x.price <= hi or abs(d) < 5 else "low" if d < 0 else "high"
            return {"low": round(lo), "mid": round(mid), "high": round(hi), "n": n, "delta": d, "verdict": "odd" if d <= -45 and x.price < lo else v}
    return None
