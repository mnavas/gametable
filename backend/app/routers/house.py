"""The house: a tavern, a club or a home that several DMs share.

- /house          what a sign-in page needs to know (nothing private)
- /tonight        the tables people can walk up to, for a phone or a TV by the door
- /house/...      for the person who runs it: the settings, the DM accounts and the tables
- /campaigns/{id}/table   for a DM in tavern mode: ask the house for a table
"""
from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import space, storage
from ..config import settings
from ..database import get_db
from ..deps import get_admin, get_current_user, get_owned_campaign
from ..house import PAUSED, can_seat, ends_at, get_house, not_over, save_house, short_code
from ..models import Booking, Campaign, PlayerSeat, User
from ..realtime import hub
from ..schemas import HouseUpdate, HouseUserCreate, HouseUserUpdate, TableAsk, TableDecision, TableReserve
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
            "tavern": h["tavern"], "lan_address": lan_address()}


@router.get("/tonight")
def tonight(db: Session = Depends(get_db)) -> dict:
    """Tables whose DM opened them to people who walk in."""
    h = get_house(db)
    out: dict = {"name": h["name"], "board": h["board"], "lan_address": lan_address(), "tables": []}
    if not h["board"]:
        return out
    if h["tavern"]:  # what the house accepted, today and the days to come
        rows = db.execute(
            select(Campaign, User.display_name, Booking).join(User, Campaign.owner_id == User.id)
            .join(Booking, Booking.campaign_id == Campaign.id)
            .where(Booking.status == "approved", Booking.kind == "open", User.status == "active", not_over(),
                   Booking.starts_at < func.now() + timedelta(days=14))
            .order_by(Booking.starts_at, Campaign.name)).all()
    else:
        rows = [(*r, None) for r in db.execute(
            select(Campaign, User.display_name).join(User, Campaign.owner_id == User.id)
            .where(Campaign.table_open.is_(True), User.status == "active").order_by(Campaign.name)).all()]
    shown: set[uuid.UUID] = set()
    for c, dm, b in rows:
        if c.id in shown:  # the same adventure next week: tonight's comes first
            continue
        shown.add(c.id)
        seats = db.scalars(select(PlayerSeat.claimed).where(PlayerSeat.campaign_id == c.id)).all()
        info = c.table_info or {}
        out["tables"].append({
            "starts_at": b.starts_at.isoformat() if b else None, "place": b.place if b else "",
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
    data = payload.model_dump(exclude_unset=True, exclude_none=True)
    if "places" in data:
        data["places"] = list(dict.fromkeys(p.strip() for p in data["places"] if p.strip()))
    return save_house(db, data)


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
             "campaigns": n,
             "status": u.status, "trusted": u.trusted, "about": u.about, "created_at": u.created_at.isoformat()} for u, n in rows]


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


@router.patch("/house/users/{user_id}")
async def update_user(user_id: uuid.UUID, payload: HouseUserUpdate, db: Session = Depends(get_db),
                      me: User = Depends(get_admin)) -> dict:
    """Approve, pause or trust a DM. Pausing sends their players and screens away now."""
    user = _user(db, user_id)
    if user.id == me.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "You run this house: your own account stays as it is")
    if payload.status:
        user.status = payload.status
    if payload.trusted is not None:
        user.trusted = payload.trusted
    if "space_mb" in payload.model_fields_set:
        user.space_mb = payload.space_mb
    db.commit()
    if payload.status == "paused":
        for cid in db.scalars(select(Campaign.id).where(Campaign.owner_id == user.id)).all():
            await hub.kick(cid, lambda c: True)
    return {"id": str(user.id), "status": user.status, "trusted": user.trusted}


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


# --- tavern mode: a table for a night ---------------------------------------------

_LIVE = ("asked", "approved")


def _booking(db: Session, b: Booking) -> dict:
    here = hub.presence(b.campaign_id) if b.campaign_id else []
    seats = db.scalars(select(PlayerSeat.claimed).where(PlayerSeat.campaign_id == b.campaign_id)).all() if b.campaign_id else []
    return {
        "id": str(b.id), "campaign_id": str(b.campaign_id) if b.campaign_id else None,
        "user_id": str(b.user_id) if b.user_id else None, "title": b.title, "dm": b.dm_name, "kind": b.kind,
        "status": b.status, "starts_at": b.starts_at.isoformat(), "hours": b.hours, "people": b.people,
        "note": b.note, "reply": b.reply, "place": b.place, "over": ends_at(b) <= datetime.now(timezone.utc),
        "seated": sum(1 for s in seats if s), "dm_here": any(v["is_dm"] for v in here),
    }


def _check_time(starts_at: datetime) -> None:
    now = datetime.now(timezone.utc)
    if not now - timedelta(hours=12) < starts_at < now + timedelta(days=180):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Pick a day between today and six months from now")


def _check_place(db: Session, b: Booking) -> None:
    """The same physical table can't be promised twice."""
    if not b.place or b.status != "approved":
        return
    end = b.starts_at + timedelta(hours=b.hours)
    others = db.scalars(select(Booking).where(
        Booking.id != b.id, Booking.status == "approved", func.lower(Booking.place) == b.place.lower(),
        Booking.starts_at < end, Booking.starts_at > b.starts_at - timedelta(hours=24))).all()
    if any(o.starts_at + timedelta(hours=o.hours) > b.starts_at for o in others):
        raise HTTPException(status.HTTP_409_CONFLICT, "That table is taken at that time")


async def _seat_or_send_away(db: Session, campaign_id: uuid.UUID | None) -> None:
    """After a yes or a no took a table away: who is inside leaves."""
    campaign = db.get(Campaign, campaign_id) if campaign_id else None
    if campaign and not can_seat(db, campaign):
        await hub.kick(campaign.id, lambda c: True)


@router.get("/house/waiting")
def waiting(db: Session = Depends(get_db), _=Depends(get_admin)) -> dict:
    """How many things need an answer from the house."""
    return {
        "dms": db.scalar(select(func.count()).select_from(User).where(User.status == "pending")) or 0,
        "tables": db.scalar(select(func.count()).select_from(Booking).where(Booking.status == "asked", not_over())) or 0,
        "space": int(space.disk()[1] < space.LOW),
    }


@router.get("/house/tables")
def house_tables(db: Session = Depends(get_db), _=Depends(get_admin)) -> list[dict]:
    """Those waiting for an answer, tonight's and the coming ones."""
    rows = db.scalars(select(Booking).where(Booking.status.in_(_LIVE), not_over())
                      .order_by(Booking.starts_at, Booking.created_at)).all()
    return [_booking(db, b) for b in rows]


@router.get("/house/history")
def house_history(since: datetime, until: datetime, db: Session = Depends(get_db), _=Depends(get_admin)) -> list[dict]:
    """The tables that were played, for the house's own accounts."""
    if since.tzinfo is None or until.tzinfo is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The dates need a time zone")
    rows = db.scalars(select(Booking).where(
        Booking.status.in_(("approved", "closed")), Booking.starts_at >= since, Booking.starts_at < until,
        Booking.starts_at <= func.now()).order_by(Booking.starts_at.desc()).limit(5000)).all()
    return [{"id": str(b.id), "title": b.title, "dm": b.dm_name, "kind": b.kind, "starts_at": b.starts_at.isoformat(),
             "hours": b.hours, "people": b.people, "place": b.place, "status": b.status} for b in rows]


@router.post("/house/tables", status_code=status.HTTP_201_CREATED)
def reserve_table(payload: TableReserve, db: Session = Depends(get_db), _=Depends(get_admin)) -> dict:
    """For a DM who called or wrote. They say for which adventure when they arrive."""
    user = _user(db, payload.user_id)
    if user.status != "active":
        raise HTTPException(status.HTTP_409_CONFLICT, "That DM's account isn't active")
    _check_time(payload.starts_at)
    b = Booking(user_id=user.id, title="", dm_name=user.display_name, status="approved", reply="",
                **payload.model_dump(exclude={"user_id", "place"}), place=payload.place.strip())
    _check_place(db, b)
    db.add(b)
    db.commit()
    return _booking(db, b)


@router.patch("/house/tables/{booking_id}")
async def decide_table(booking_id: uuid.UUID, payload: TableDecision, db: Session = Depends(get_db),
                       _=Depends(get_admin)) -> dict:
    """Accept, refuse, change or close a table."""
    b = db.get(Booking, booking_id)
    if not b:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Table not found")
    data = payload.model_dump(exclude_unset=True, exclude_none=True)
    if b.status == "cancelled" and data.get("status") == "approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "The DM cancelled that table")
    if data.get("status") == "approved" and b.status != "approved" and b.user_id:
        user = db.get(User, b.user_id)
        if user and user.status != "active":
            raise HTTPException(status.HTTP_409_CONFLICT, "That DM's account isn't active")
    if "starts_at" in data:
        _check_time(data["starts_at"])
    for k, v in data.items():
        setattr(b, k, v.strip() if isinstance(v, str) else v)
    with db.no_autoflush:
        _check_place(db, b)
    db.commit()
    await _seat_or_send_away(db, b.campaign_id)
    return _booking(db, b)


@router.get("/campaigns/{campaign_id}/table")
def my_table(campaign: Campaign = Depends(get_owned_campaign), db: Session = Depends(get_db),
             me: User = Depends(get_current_user)) -> dict:
    """What the DM's Invite panel needs: may players come in, and what did the house say?"""
    h = get_house(db)
    out: dict = {"tavern": h["tavern"], "open": can_seat(db, campaign), "paused": me.status != "active",
                 "skips": me.trusted or me.is_admin, "tables": [], "reserved": []}
    if h["tavern"]:
        mine = db.scalars(select(Booking).where(
            Booking.campaign_id == campaign.id, not_over(),
            Booking.status.in_(("asked", "approved", "refused"))).order_by(Booking.starts_at)).all()
        free = db.scalars(select(Booking).where(
            Booking.user_id == me.id, Booking.campaign_id.is_(None), Booking.status == "approved", not_over())
            .order_by(Booking.starts_at)).all()
        out["tables"], out["reserved"] = [_booking(db, b) for b in mine], [_booking(db, b) for b in free]
    return out


@router.post("/campaigns/{campaign_id}/table", status_code=status.HTTP_201_CREATED)
def ask_table(payload: TableAsk, campaign: Campaign = Depends(get_owned_campaign), db: Session = Depends(get_db),
              me: User = Depends(get_current_user)) -> dict:
    if not get_house(db)["tavern"]:
        raise HTTPException(status.HTTP_409_CONFLICT, "Here you don't need to ask for a table")
    if me.status != "active":
        raise HTTPException(status.HTTP_403_FORBIDDEN, PAUSED)
    _check_time(payload.starts_at)
    waiting_now = db.scalar(select(func.count()).select_from(Booking).where(
        Booking.user_id == me.id, Booking.status.in_(_LIVE), not_over())) or 0
    if waiting_now >= 12:
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have many tables asked for. Cancel one first")
    b = Booking(campaign_id=campaign.id, user_id=me.id, title=campaign.name, dm_name=me.display_name,
                status="approved" if me.trusted or me.is_admin else "asked", reply="", place="", **payload.model_dump())
    db.add(b)
    db.commit()
    return _booking(db, b)


def _own_booking(db: Session, me: User, booking_id: uuid.UUID) -> Booking:
    b = db.get(Booking, booking_id)
    if not b or b.user_id != me.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Table not found")
    return b


@router.post("/campaigns/{campaign_id}/table/{booking_id}/use")
def use_reserved(booking_id: uuid.UUID, campaign: Campaign = Depends(get_owned_campaign),
                 db: Session = Depends(get_db), me: User = Depends(get_current_user)) -> dict:
    """The house reserved a table: play this adventure at it."""
    b = _own_booking(db, me, booking_id)
    if b.campaign_id or b.status != "approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "That table is already in use")
    b.campaign_id, b.title = campaign.id, campaign.name
    db.commit()
    return _booking(db, b)


@router.delete("/campaigns/{campaign_id}/table/{booking_id}", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_table(booking_id: uuid.UUID, campaign: Campaign = Depends(get_owned_campaign),
                       db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    """Until it starts. After that only the house closes it, so its record is right."""
    b = _own_booking(db, me, booking_id)
    if b.campaign_id != campaign.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Table not found")
    if b.status == "approved" and b.starts_at <= datetime.now(timezone.utc):
        raise HTTPException(status.HTTP_409_CONFLICT, "It already started. The house closes it")
    b.status = "cancelled"
    db.commit()
    await _seat_or_send_away(db, b.campaign_id)
