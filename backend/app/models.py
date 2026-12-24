from datetime import date, datetime, timezone

from sqlalchemy import (
    BigInteger, Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, String, Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def now() -> datetime:
    return datetime.now(timezone.utc)


class Listing(Base):
    __tablename__ = "listings"
    __table_args__ = (
        UniqueConstraint("source", "source_id", name="uq_source"),
        Index("ix_feed", "city", "deal", "active", "is_canonical", "posted_at"),
        Index("ix_geo", "lat", "lng"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    source: Mapped[str] = mapped_column(String(24))          # 4zida | cityexpert | tg
    source_id: Mapped[str] = mapped_column(String(80))
    source_name: Mapped[str | None] = mapped_column(String(120))  # channel title etc.
    url: Mapped[str] = mapped_column(Text)

    deal: Mapped[str] = mapped_column(String(8))              # sale | rent | daily
    city: Mapped[str] = mapped_column(String(16))             # beograd | novi-sad
    district: Mapped[str | None] = mapped_column(String(64))  # opština
    area: Mapped[str | None] = mapped_column(String(96))      # naselje
    address: Mapped[str | None] = mapped_column(String(200))
    lat: Mapped[float | None] = mapped_column(Float)
    lng: Mapped[float | None] = mapped_column(Float)
    geo_exact: Mapped[bool] = mapped_column(Boolean, default=False)
    geo_tried: Mapped[bool | None] = mapped_column(Boolean)  # address geocoding attempted
    photo_ok: Mapped[bool | None] = mapped_column(Boolean)   # None = not checked yet (photoqa job)
    photo_qa: Mapped[list | None] = mapped_column(JSONB)     # per photo: {u, s(score), k(kind), h(dhash)}
    qscore: Mapped[int | None] = mapped_column(Integer)      # 0..100 listing quality, used for ranking
    # listings published on the site by users (source = "user")
    owner_id: Mapped[int | None] = mapped_column(Integer, index=True)
    status: Mapped[str | None] = mapped_column(String(12))   # pending | active | rejected | closed
    contacts: Mapped[dict | None] = mapped_column(JSONB)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    bumped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    views: Mapped[int | None] = mapped_column(Integer)
    contact_clicks: Mapped[int | None] = mapped_column(Integer)
    reject_reason: Mapped[str | None] = mapped_column(String(300))

    price: Mapped[float | None] = mapped_column(Float)        # EUR (per month / per night / total)
    m2: Mapped[float | None] = mapped_column(Float)
    price_m2: Mapped[float | None] = mapped_column(Float)
    rooms: Mapped[float | None] = mapped_column(Float)        # 0.5 = garsonjera
    floor: Mapped[int | None] = mapped_column(Integer)        # 0 = prizemlje
    total_floors: Mapped[int | None] = mapped_column(Integer)
    furnished: Mapped[str | None] = mapped_column(String(8))  # yes | semi | no
    pets: Mapped[bool | None] = mapped_column(Boolean)
    elevator: Mapped[bool | None] = mapped_column(Boolean)
    parking: Mapped[bool | None] = mapped_column(Boolean)
    terrace: Mapped[bool | None] = mapped_column(Boolean)
    ac: Mapped[bool | None] = mapped_column(Boolean)
    heating: Mapped[str | None] = mapped_column(String(24))
    deposit: Mapped[float | None] = mapped_column(Float)
    advertiser: Mapped[str | None] = mapped_column(String(8))  # owner | agency

    title: Mapped[str | None] = mapped_column(String(300))
    description: Mapped[str | None] = mapped_column(Text)
    lang: Mapped[str | None] = mapped_column(String(4))
    translations: Mapped[dict] = mapped_column(JSONB, default=dict)
    photos: Mapped[list] = mapped_column(JSONB, default=list)
    phash: Mapped[str | None] = mapped_column(String(32))

    posted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    first_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    hidden_reason: Mapped[str | None] = mapped_column(String(40))

    group_id: Mapped[int | None] = mapped_column(Integer, index=True)
    is_canonical: Mapped[bool] = mapped_column(Boolean, default=True)
    dup_count: Mapped[int] = mapped_column(Integer, default=0)
    price_history: Mapped[list] = mapped_column(JSONB, default=list)
    market_delta: Mapped[float | None] = mapped_column(Float)  # % vs district median
    notified: Mapped[bool] = mapped_column(Boolean, default=False)
    detail_done: Mapped[bool] = mapped_column(Boolean, default=False)
    dedup_done: Mapped[bool] = mapped_column(Boolean, default=False)
    top_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))      # promotion: first places
    color_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))    # promotion: coloured card
    detail_tries: Mapped[int] = mapped_column(Integer, default=0)
    raw: Mapped[dict] = mapped_column(JSONB, default=dict)
    search_text: Mapped[str | None] = mapped_column(Text)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    tg_id: Mapped[int | None] = mapped_column(BigInteger, unique=True)
    email: Mapped[str | None] = mapped_column(String(160), unique=True)
    pass_hash: Mapped[str | None] = mapped_column(String(200))
    is_admin: Mapped[bool | None] = mapped_column(Boolean)
    is_mod: Mapped[bool | None] = mapped_column(Boolean)            # moderator: checks flats, complaints and masters, nothing else
    prefs: Mapped[dict | None] = mapped_column(JSONB)               # {messages, searches, prices, news}: False = off
    name: Mapped[str | None] = mapped_column(String(120))
    username: Mapped[str | None] = mapped_column(String(64))
    lang: Mapped[str] = mapped_column(String(4), default="sr")
    bot_blocked: Mapped[bool] = mapped_column(Boolean, default=False)
    price_alerts: Mapped[bool | None] = mapped_column(Boolean)   # None/True = on
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    # account / publishing
    role: Mapped[str | None] = mapped_column(String(12))            # seeker | owner | agent
    onboarded: Mapped[bool | None] = mapped_column(Boolean)
    phone: Mapped[str | None] = mapped_column(String(32))
    contacts: Mapped[dict | None] = mapped_column(JSONB)            # {telegram, whatsapp, viber, phone, show_phone}
    agency: Mapped[str | None] = mapped_column(String(120))
    bio: Mapped[str | None] = mapped_column(Text)
    avatar: Mapped[str | None] = mapped_column(String(200))
    slug: Mapped[str | None] = mapped_column(String(40), unique=True)
    ref_code: Mapped[str | None] = mapped_column(String(12), unique=True)
    referred_by: Mapped[int | None] = mapped_column(Integer)
    bump_credits: Mapped[int | None] = mapped_column(Integer)
    partner: Mapped[bool | None] = mapped_column(Boolean)           # verified link / autopost → «Партнёр»
    trusted: Mapped[bool | None] = mapped_column(Boolean)           # skips moderation
    banned: Mapped[bool | None] = mapped_column(Boolean)
    ghost: Mapped[bool | None] = mapped_column(Boolean)             # holds the card of a master the owner added; nobody signs in to it


class AuthSession(Base):
    __tablename__ = "sessions"
    token: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class LoginCode(Base):
    __tablename__ = "login_codes"
    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class SavedSearch(Base):
    __tablename__ = "saved_searches"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    filters: Mapped[dict] = mapped_column(JSONB, default=dict)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    sent_count: Mapped[int] = mapped_column(Integer, default=0)
    seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))   # new flats up to here were announced in the app
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class SentNotice(Base):
    __tablename__ = "sent_notices"
    __table_args__ = (UniqueConstraint("search_id", "group_key", name="uq_sent"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    search_id: Mapped[int] = mapped_column(ForeignKey("saved_searches.id", ondelete="CASCADE"))
    group_key: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Favorite(Base):
    __tablename__ = "favorites"
    __table_args__ = (UniqueConstraint("user_id", "listing_id", name="uq_fav"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"))
    notified_price: Mapped[int | None] = mapped_column(Integer)   # last price the user knows about (drop alerts)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Source(Base):
    """Telegram channels/chats that are read for listings."""
    __tablename__ = "sources"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    handle: Mapped[str] = mapped_column(String(64), unique=True)
    title: Mapped[str | None] = mapped_column(String(160))
    city: Mapped[str | None] = mapped_column(String(16))   # default city if post doesn't say
    deal: Mapped[str | None] = mapped_column(String(8))    # default deal if post doesn't say
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_post_id: Mapped[int] = mapped_column(Integer, default=0)
    taken: Mapped[int] = mapped_column(Integer, default=0)
    skipped: Mapped[int] = mapped_column(Integer, default=0)
    last_run: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(Text)


class RunLog(Base):
    __tablename__ = "run_logs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    job: Mapped[str] = mapped_column(String(32))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    stats: Mapped[dict] = mapped_column(JSONB, default=dict)
    error: Mapped[str | None] = mapped_column(Text)


class GeoCache(Base):
    """Address → coordinates (Nominatim), so each address is looked up once."""
    __tablename__ = "geocache"
    q: Mapped[str] = mapped_column(String(300), primary_key=True)
    lat: Mapped[float | None] = mapped_column(Float)
    lng: Mapped[float | None] = mapped_column(Float)
    exact: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PartnerLink(Base):
    """A place where a user links to us: Telegram channel, website, Instagram — checked automatically (IG by admin)."""
    __tablename__ = "partner_links"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(12))            # telegram | site | instagram
    url: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(12), default="pending")   # pending | ok | missing | review
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    note: Mapped[str | None] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Channel(Base):
    """User's Telegram channel where our bot auto-posts their new apartments."""
    __tablename__ = "channels"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    chat_id: Mapped[int] = mapped_column(BigInteger, unique=True)
    title: Mapped[str | None] = mapped_column(String(200))
    username: Mapped[str | None] = mapped_column(String(64))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    posts: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Report(Base):
    """A visitor's complaint about a listing (scam, already rented, wrong price…)."""
    __tablename__ = "reports"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int | None] = mapped_column(Integer)
    who: Mapped[str] = mapped_column(String(64))            # user id or hashed ip — one report per listing per person
    reason: Mapped[str] = mapped_column(String(16))         # scam | gone | price | photos | agent | other
    text: Mapped[str | None] = mapped_column(String(600))
    status: Mapped[str] = mapped_column(String(10), default="open")   # open | done
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ListingDay(Base):
    """Per-day counters for apartments posted on Kvart (owner stats)."""
    __tablename__ = "listing_days"
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    impressions: Mapped[int] = mapped_column(Integer, default=0)
    views: Mapped[int] = mapped_column(Integer, default=0)
    contacts: Mapped[int] = mapped_column(Integer, default=0)
    favs: Mapped[int] = mapped_column(Integer, default=0)
    src: Mapped[dict] = mapped_column(JSONB, default=dict)   # where the views came from: feed, tg, share, widget, agent, bot, direct


# ------------------------------------------------------------------ Kvart: chats, services, notices

class Chat(Base):
    """A talk between two people about an apartment, a master or a service request."""
    __tablename__ = "chats"
    __table_args__ = (UniqueConstraint("topic", "topic_id", "guest_id", name="uq_chat"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    topic: Mapped[str] = mapped_column(String(10))           # listing | provider | request
    topic_id: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(200), default="")
    host_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)    # who is written to
    guest_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)   # who writes first
    host_read: Mapped[int] = mapped_column(Integer, default=0)      # last message id seen
    guest_read: Mapped[int] = mapped_column(Integer, default=0)
    blocked_by: Mapped[int | None] = mapped_column(Integer)
    last_text: Mapped[str | None] = mapped_column(String(200))
    last_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (UniqueConstraint("sender_id", "client_id", name="uq_msg_client"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    chat_id: Mapped[int] = mapped_column(ForeignKey("chats.id", ondelete="CASCADE"), index=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    client_id: Mapped[str] = mapped_column(String(40))       # made on the phone: a resend after an outage is not a duplicate
    text: Mapped[str | None] = mapped_column(Text)
    photo: Mapped[str | None] = mapped_column(String(200))
    reply_to: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Notice(Base):
    __tablename__ = "notices"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(12))            # listing | price | search | service | news
    title: Mapped[str] = mapped_column(String(200))
    text: Mapped[str | None] = mapped_column(String(400))
    link: Mapped[str | None] = mapped_column(String(200))
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Provider(Base):
    """A master's card in one service category."""
    __tablename__ = "providers"
    __table_args__ = (UniqueConstraint("user_id", "category", name="uq_provider"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(16), index=True)
    name: Mapped[str] = mapped_column(String(120))
    about: Mapped[str] = mapped_column(String(1000))
    area: Mapped[str | None] = mapped_column(String(120))
    price: Mapped[str | None] = mapped_column(String(80))
    phone: Mapped[str | None] = mapped_column(String(32))
    photo: Mapped[str | None] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(10), default="pending")   # pending | active | rejected | hidden
    reason: Mapped[str | None] = mapped_column(String(300))
    claim: Mapped[str | None] = mapped_column(String(32), unique=True)   # the master has not taken the card yet
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ServiceRequest(Base):
    __tablename__ = "service_requests"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(16), index=True)
    text: Mapped[str] = mapped_column(String(1500))
    area: Mapped[str | None] = mapped_column(String(120))
    when: Mapped[str | None] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(10), default="open")      # open | closed | hidden
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Setting(Base):
    """Numbers the admin changes on the fly (duplicate thresholds, price alarms)."""
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    value: Mapped[float] = mapped_column(Float)


class DupCheck(Base):
    """«Are these two the same flat?» — the answers are kept to tune the thresholds later."""
    __tablename__ = "dup_checks"
    __table_args__ = (UniqueConstraint("listing_id", "other_id", name="uq_dup"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), index=True)
    other_id: Mapped[int] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"))
    hard: Mapped[bool] = mapped_column(Boolean, default=False)
    photo_dist: Mapped[int | None] = mapped_column(Integer)      # differing bits of the photo fingerprints, 0..64
    text_sim: Mapped[float | None] = mapped_column(Float)        # 0..1
    decision: Mapped[str | None] = mapped_column(String(10))     # same | different
    decided_by: Mapped[int | None] = mapped_column(Integer)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Review(Base):
    """Stars for a master from somebody who talked with him."""
    __tablename__ = "reviews"
    __table_args__ = (UniqueConstraint("provider_id", "user_id", name="uq_review"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    provider_id: Mapped[int] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    stars: Mapped[int] = mapped_column(Integer)
    text: Mapped[str | None] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Event(Base):
    """Who (a random browser id) did what on which day: the source of the admin's metrics."""
    __tablename__ = "events"
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    kind: Mapped[str] = mapped_column(String(10), primary_key=True)     # open | search | view | contact
    who: Mapped[str] = mapped_column(String(32), primary_key=True)
    n: Mapped[int] = mapped_column(Integer, default=1)


class PushSub(Base):
    """A browser that agreed to show notifications."""
    __tablename__ = "push_subs"
    endpoint: Mapped[str] = mapped_column(String(1000), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    p256dh: Mapped[str] = mapped_column(String(200))
    auth: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ResetLink(Base):
    """«Забыли пароль?»: only a hash of the link is kept, it works once and for an hour."""
    __tablename__ = "reset_links"
    hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PromoOrder(Base):
    """A paid (Telegram Stars) or gifted promotion of a listing."""
    __tablename__ = "promo_orders"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    listing_id: Mapped[int | None] = mapped_column(ForeignKey("listings.id", ondelete="SET NULL"), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    kind: Mapped[str] = mapped_column(String(8))             # top | color
    days: Mapped[int] = mapped_column(Integer)
    stars: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(10), default="new")   # new | paid | gift | refunded
    payer: Mapped[int | None] = mapped_column(BigInteger)            # Telegram id: needed for a refund
    charge: Mapped[str | None] = mapped_column(String(200), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
