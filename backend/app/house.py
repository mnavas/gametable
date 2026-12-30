"""What the person who runs this GameTable decided: its name, who can open a DM
account, and whether there is a public "Tables tonight" page."""
from __future__ import annotations

import secrets
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import settings
from .models import Booking, Campaign, HouseSetting, User

# No vowels and nothing that looks like something else: easy to read off a TV and to type.
LETTERS = "BCDFGHJKLMNPQRSTVWXZ"


def short_code(n: int = 4) -> str:
    return "".join(secrets.choice(LETTERS) for _ in range(n))


def clean_code(text: str) -> str:
    return "".join(ch for ch in text.upper() if ch.isalnum())


# Tavern mode is off until somebody turns it on: a home needs none of it.
_DEFAULTS = {"name": "", "board": True, "code": "", "tavern": False, "places": [],
             "space_mb": 2048}  # for each DM; 0 is no limit


def _full(saved: dict) -> dict:
    first = {"open": "open", "closed": "closed"}.get(settings.allow_registration, "code")
    return {**_DEFAULTS, "registration": first, **saved}


def get_house(db: Session) -> dict:
    row = db.get(HouseSetting, "house")
    house = _full(row.value if row else {})
    if not house["code"]:
        house = save_house(db, {"code": short_code(6)})
    return house


def save_house(db: Session, changes: dict) -> dict:
    row = db.get(HouseSetting, "house")
    if not row:
        row = HouseSetting(key="house", value={})
        db.add(row)
    row.value = {**row.value, **changes}
    db.commit()
    return _full(row.value)


# --- tavern mode: players sit down only at a table the house accepted ----------------

# A game that runs late isn't cut off: a table lasts its hours and then this long.
OVERTIME = timedelta(hours=8)


def ends_at(b: Booking) -> datetime:
    return b.starts_at + timedelta(hours=b.hours) + OVERTIME


def not_over():
    """The same as `ends_at(b) > now`, for a query."""
    return Booking.starts_at + func.make_interval(0, 0, 0, 0, 0, 0, Booking.hours * 3600) + OVERTIME > func.now()


def can_seat(db: Session, campaign: Campaign) -> bool:
    """May players and screens open this table now?"""
    owner = db.get(User, campaign.owner_id)
    if not owner or owner.status != "active":
        return False
    if owner.is_admin or not get_house(db)["tavern"]:
        return True
    return db.scalar(select(Booking.id).where(
        Booking.campaign_id == campaign.id, Booking.status == "approved", not_over()).limit(1)) is not None


PAUSED = "The house paused your account. Talk to them"
