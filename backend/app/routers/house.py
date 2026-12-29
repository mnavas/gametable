"""The house: a tavern, a club or a home that several DMs share.

- /house          what a sign-in page needs to know (nothing private)
- /tonight        the tables people can walk up to, for a phone or a TV by the door
- /house/...      for the person who runs it: the settings and the DM accounts
"""
from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import storage
from ..config import settings
from ..database import get_db
from ..deps import get_admin
from ..house import get_house, save_house, short_code
from ..models import Campaign, PlayerSeat, User
from ..realtime import hub
from ..schemas import HouseUpdate, HouseUserCreate
from ..security import hash_password
from .screens import table_link

router = APIRouter(tags=["house"])


def lan_address() -> str | None:
    return next((a.strip() for a in settings.host_lan_ip.split(",") if a.strip()), None)


@router.get("/house")
def house(db: Session = Depends(get_db)) -> dict:
    h = get_house(db)
    users = db.scalar(select(func.count()).select_from(User)) or 0
    return {"name": h["name"], "registration": h["registration"] if users else "first", "board": h["board"],
            "lan_address": lan_address()}


@router.get("/tonight")
def tonight(db: Session = Depends(get_db)) -> dict:
    """Tables whose DM opened them to people who walk in."""
    h = get_house(db)
    out: dict = {"name": h["name"], "board": h["board"], "lan_address": lan_address(), "tables": []}
    if not h["board"]:
        return out
    rows = db.execute(select(Campaign, User.display_name).join(User, Campaign.owner_id == User.id)
                      .where(Campaign.table_open.is_(True)).order_by(Campaign.name)).all()
    for c, dm in rows:
        seats = db.scalars(select(PlayerSeat.claimed).where(PlayerSeat.campaign_id == c.id)).all()
        info = c.table_info or {}
        out["tables"].append({
            "name": c.name, "dm": dm, "blurb": info.get("blurb", ""), "when": info.get("when", ""),
            "level": info.get("level", ""), "seats": len(seats), "free": sum(1 for s in seats if not s),
            "token": table_link(db, c).token, "dm_here": any(v["is_dm"] for v in hub.presence(c.id)),
        })
    return out


@router.get("/house/settings")
def house_settings(db: Session = Depends(get_db), _=Depends(get_admin)) -> dict:
    return get_house(db)


@router.patch("/house/settings")
def update_house(payload: HouseUpdate, db: Session = Depends(get_db), _=Depends(get_admin)) -> dict:
    return save_house(db, payload.model_dump(exclude_unset=True, exclude_none=True))


@router.post("/house/code")
def new_code(db: Session = Depends(get_db), _=Depends(get_admin)) -> dict:
    return save_house(db, {"code": short_code(6)})


# --- the DM accounts --------------------------------------------------------------

def _temp_password() -> str:
    return f"{short_code(4)}-{short_code(4)}-{secrets.randbelow(90) + 10}".lower()


@router.get("/house/users")
def list_users(db: Session = Depends(get_db), _=Depends(get_admin)) -> list[dict]:
    rows = db.execute(select(User, func.count(Campaign.id)).outerjoin(Campaign, Campaign.owner_id == User.id)
                      .group_by(User.id).order_by(User.created_at)).all()
    return [{"id": str(u.id), "email": u.email, "display_name": u.display_name, "is_admin": u.is_admin,
             "campaigns": n, "created_at": u.created_at.isoformat()} for u, n in rows]


@router.post("/house/users", status_code=status.HTTP_201_CREATED)
def create_user(payload: HouseUserCreate, db: Session = Depends(get_db), _=Depends(get_admin)) -> dict:
    """An account for a DM, with a password to hand over. It is shown once."""
    if db.scalar(select(User).where(User.email == payload.email.lower())):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
    password = _temp_password()
    user = User(email=payload.email.lower(), display_name=payload.display_name, password_hash=hash_password(password))
    db.add(user)
    db.commit()
    return {"id": str(user.id), "email": user.email, "password": password}


def _user(db: Session, user_id: uuid.UUID) -> User:
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found")
    return user


@router.post("/house/users/{user_id}/password")
def reset_password(user_id: uuid.UUID, db: Session = Depends(get_db), _=Depends(get_admin)) -> dict:
    """For a DM who forgot theirs. Signs them out everywhere."""
    user = _user(db, user_id)
    password = _temp_password()
    user.password_hash = hash_password(password)
    user.password_changed_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": str(user.id), "email": user.email, "password": password}


@router.delete("/house/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(user_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_admin)):
    """The account and every campaign in it."""
    user = _user(db, user_id)
    if user.id == me.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "You can't delete your own account here")
    ids = db.scalars(select(Campaign.id).where(Campaign.owner_id == user.id)).all()
    db.delete(user)
    db.commit()
    for cid in ids:
        storage.delete_campaign_media(cid)
        await hub.kick(cid, lambda c: True)
