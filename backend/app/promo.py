"""Promotion of a listing: first places or a coloured card. Paid with Telegram Stars, or given by the admin for free."""
from __future__ import annotations

import logging
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import tgapi
from .api import need_admin, need_user
from .config import bot_name
from .db import get_db, session_scope
from .kvart import add_notice, limit
from .models import Listing, PromoOrder, User, now
from .review import settings
from .say import say

router = APIRouter()
log = logging.getLogger("promo")
KINDS = {"top": ("Первым в поиске", "top_until"), "color": ("Цветная карточка", "color_until")}


def offers(db: Session) -> list[dict]:
    s = settings(db)
    return [{"kind": k, "days": int(s[f"promo_{k}_days"]), "stars": int(s[f"promo_{k}_stars"])} for k in KINDS]


def on(db: Session) -> bool:
    return bool(bot_name()) and settings(db)["promo_on"] >= 1


def give(db: Session, x: Listing, kind: str, days: int):
    col = KINDS[kind][1]
    setattr(x, col, max(getattr(x, col) or now(), now()) + timedelta(days=days))


@router.get("/api/promo")
def promo(db: Session = Depends(get_db)):
    return {"on": on(db), "items": offers(db)}


class PromoIn(BaseModel):
    listing: int
    kind: str


@router.post("/api/promo")
def promo_buy(body: PromoIn, user: User = Depends(need_user), db: Session = Depends(get_db)):
    if body.kind not in KINDS or not on(db):
        raise HTTPException(400)
    x = db.get(Listing, body.listing)
    if not x or x.owner_id != user.id or x.status != "active":
        raise HTTPException(404)
    limit(f"promo:{user.id}", 20, 3600)
    o = next(i for i in offers(db) if i["kind"] == body.kind)
    order = PromoOrder(listing_id=x.id, user_id=user.id, kind=body.kind, days=o["days"], stars=o["stars"])
    db.add(order)
    db.commit()
    name = say(user.lang, KINDS[body.kind][0])
    r = tgapi.call("createInvoiceLink", title=name[:32], description=f"{x.title or 'Kvart'}. {say(user.lang, 'Дней: {}', o['days'])}"[:255], payload=f"promo:{order.id}",
                   provider_token="", currency="XTR", prices=[{"label": name, "amount": o["stars"]}])
    if not r or not r.get("ok"):
        raise HTTPException(503, "stars")
    return {"url": r["result"]}


# ---- called by the bot

def check(query: dict) -> str | None:
    """Telegram asks right before taking the money. None = go on."""
    with session_scope() as s:
        o = _order(s, query.get("invoice_payload"))
        x = s.get(Listing, o.listing_id) if o and o.listing_id else None
        if not o or o.status != "new" or query.get("currency") != "XTR" or query.get("total_amount") != o.stars:
            return "Счёт устарел. Откройте сайт и создайте новый"
        if not x or x.status != "active":
            return "Объявление уже снято, продвигать нечего"
    return None


def paid(msg: dict) -> bool:
    p = msg["successful_payment"]
    try:
        with session_scope() as s:
            o = _order(s, p.get("invoice_payload"))
            if not o or o.status != "new":
                return False
            o.status, o.charge, o.payer = "paid", p["telegram_payment_charge_id"], msg["from"]["id"]
            s.flush()
            x = s.get(Listing, o.listing_id) if o.listing_id else None
            if x:
                give(s, x, o.kind, o.days)
                add_notice(s, o.user_id, "listing", "Продвижение включено", KINDS[o.kind][0], "/my")
        return True
    except IntegrityError:      # Telegram repeated the update
        return False


def _order(s: Session, payload: str | None) -> PromoOrder | None:
    n = (payload or "").removeprefix("promo:")
    return s.get(PromoOrder, int(n), with_for_update=True) if n.isdigit() else None


# ---- admin

@router.get("/api/admin/promo")
def orders(admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    rows = db.execute(select(PromoOrder, Listing, User).outerjoin(Listing, Listing.id == PromoOrder.listing_id).outerjoin(User, User.id == PromoOrder.user_id)
                      .where(PromoOrder.status != "new").order_by(desc(PromoOrder.id)).limit(100)).all()
    return {"bot": bool(bot_name()), "items": [{"id": o.id, "listing": o.listing_id, "title": x.title if x else None, "by": u.name if u else None, "kind": o.kind, "days": o.days,
                                                "stars": o.stars, "status": o.status, "at": o.created_at.isoformat()} for o, x, u in rows]}


@router.post("/api/admin/promo")
def gift(body: PromoIn, admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    x = db.get(Listing, body.listing)
    if body.kind not in KINDS or not x or not x.active:
        raise HTTPException(404)
    days = next(i for i in offers(db) if i["kind"] == body.kind)["days"]
    give(db, x, body.kind, days)
    db.add(PromoOrder(listing_id=x.id, user_id=x.owner_id, kind=body.kind, days=days, stars=0, status="gift"))
    db.commit()
    return {"days": days}


@router.post("/api/admin/promo/{oid}/refund")
def refund(oid: int, admin: User = Depends(need_admin), db: Session = Depends(get_db)):
    o = db.get(PromoOrder, oid, with_for_update=True)
    if not o or o.status not in ("paid", "gift"):
        raise HTTPException(404)
    if o.status == "paid":
        r = tgapi.call("refundStarPayment", user_id=o.payer, telegram_payment_charge_id=o.charge)
        if not r or not (r.get("ok") or "ALREADY_REFUNDED" in str(r.get("description"))):
            raise HTTPException(503, "stars")
    x = db.get(Listing, o.listing_id) if o.listing_id else None
    if x:
        col = KINDS[o.kind][1]
        t = getattr(x, col)
        setattr(x, col, t - timedelta(days=o.days) if t else None)
    o.status = "refunded"
    db.commit()
    return {"ok": True}
