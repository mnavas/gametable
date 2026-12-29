"""What the person who runs this GameTable decided: its name, who can open a DM
account, and whether there is a public "Tables tonight" page."""
from __future__ import annotations

import secrets

from sqlalchemy.orm import Session

from .config import settings
from .models import HouseSetting

# No vowels and nothing that looks like something else: easy to read off a TV and to type.
LETTERS = "BCDFGHJKLMNPQRSTVWXZ"


def short_code(n: int = 4) -> str:
    return "".join(secrets.choice(LETTERS) for _ in range(n))


def clean_code(text: str) -> str:
    return "".join(ch for ch in text.upper() if ch.isalnum())


def get_house(db: Session) -> dict:
    row = db.get(HouseSetting, "house")
    first = {"open": "open", "closed": "closed"}.get(settings.allow_registration, "code")
    house = {"name": "", "registration": first, "board": True, "code": "", **(row.value if row else {})}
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
    first = {"open": "open", "closed": "closed"}.get(settings.allow_registration, "code")
    return {"name": "", "registration": first, "board": True, "code": "", **row.value}
