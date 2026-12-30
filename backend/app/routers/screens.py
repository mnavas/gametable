"""Screens: a TV, projector or spare monitor as the table.

The TV opens /tv, which asks for a code and shows it. A DM types that code and the TV
shows their table until they take it off. A TV never signs in and never gets
more than a player would; its `secret` only lets it ask "what do I show?".
"""
from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import SessionLocal, get_db
from ..deps import get_owned_campaign
from ..house import can_seat, clean_code, get_house, short_code
from ..models import Campaign, DiceRoll, Screen, ShareLink
from ..realtime import Connection, hub
from ..schemas import DiceRollOut, ScreenConnect, ScreenOut, ScreenSettings, ScreenUpdate, ScreenView
from ..security import generate_share_token
from .combat import public_combat

router = APIRouter(tags=["screens"])

_FORGET_IDLE = timedelta(days=2)  # a code nobody used
_FORGET = timedelta(days=120)     # a TV nobody turned on any more
_MAX_IDLE = 200


def table_link(db: Session, campaign: Campaign) -> ShareLink:
    """The table's current link for players, made if there is none."""
    now = datetime.now(timezone.utc)
    links = db.scalars(select(ShareLink).where(
        ShareLink.campaign_id == campaign.id, ShareLink.revoked.is_(False), ShareLink.kind == "shared"
    ).order_by(ShareLink.created_at)).all()
    link = next((k for k in links if not k.expires_at or k.expires_at > now), None)
    if not link:
        link = ShareLink(campaign_id=campaign.id, token=generate_share_token(), label="Table link")
        db.add(link)
        db.commit()
    return link


def _new_code(db: Session) -> str:
    while True:
        code = short_code(4)
        if not db.scalar(select(Screen.id).where(Screen.code == code)):
            return code


def _make(db: Session, campaign: Campaign | None = None, name: str = "") -> Screen:
    s = Screen(code=_new_code(db), secret=secrets.token_urlsafe(24), name=name,
               campaign_id=campaign.id if campaign else None,
               settings=ScreenSettings().model_dump(), view=ScreenView().model_dump())
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _by_secret(db: Session, secret: str) -> Screen:
    s = db.scalar(select(Screen).where(Screen.secret == secret))
    if not s:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This screen isn't known here any more")
    return s


def _out(s: Screen) -> dict:
    conn = hub.screens(s.campaign_id).get(s.id) if s.campaign_id else None
    return ScreenOut(id=s.id, name=s.name, settings=ScreenSettings(**s.settings), view=ScreenView(**s.view),
                     online=conn is not None, rect=conn.rect if conn else None).model_dump(mode="json")


# --- the TV ---------------------------------------------------------------------

@router.post("/screens", status_code=status.HTTP_201_CREATED)
def new_screen(db: Session = Depends(get_db)) -> dict:
    now = datetime.now(timezone.utc)
    db.execute(delete(Screen).where(Screen.campaign_id.is_(None), Screen.last_seen < now - _FORGET_IDLE))
    db.execute(delete(Screen).where(Screen.last_seen < now - _FORGET))
    if (db.scalar(select(func.count()).select_from(Screen).where(Screen.campaign_id.is_(None))) or 0) >= _MAX_IDLE:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many screens are waiting. Try again later")
    s = _make(db)
    return {"code": s.code, "secret": s.secret}


@router.get("/screens/state")
def screen_state(secret: str = Query(..., max_length=64), db: Session = Depends(get_db)) -> dict:
    """Asked every few seconds by a TV that is waiting for a table."""
    s = _by_secret(db, secret)
    s.last_seen = datetime.now(timezone.utc)
    db.commit()
    h = get_house(db)
    campaign = db.get(Campaign, s.campaign_id) if s.campaign_id else None
    held = campaign is not None and not can_seat(db, campaign)  # paired, but the house hasn't opened it
    return {"code": s.code, "connected": campaign is not None and not held,
            "held": campaign.name if held else None, "house": h["name"], "board": h["board"]}


@router.websocket("/ws/screen")
async def screen_socket(websocket: WebSocket, secret: str = Query(...)):
    from .ws import _pump, build_snapshot

    with SessionLocal() as db:
        s = db.scalar(select(Screen).where(Screen.secret == secret))
        campaign = db.get(Campaign, s.campaign_id) if s and s.campaign_id else None
        if not s or not campaign or not can_seat(db, campaign):
            await websocket.close(code=4404)
            return
        s.last_seen = datetime.now(timezone.utc)
        db.commit()
        campaign_id, screen_id = campaign.id, s.id
        snapshot = build_snapshot(db, campaign, is_dm=False)
        snapshot["combat"] = public_combat(db, campaign)
        rolls = db.scalars(select(DiceRoll).where(DiceRoll.campaign_id == campaign.id, DiceRoll.visibility == "public")
                           .order_by(DiceRoll.created_at.desc()).limit(6)).all()
        snapshot["rolls"] = [DiceRollOut.model_validate(r).model_dump(mode="json") for r in rolls]
        snapshot["screen"] = {"name": s.name, "settings": s.settings, "view": s.view}
        snapshot["table"] = {"name": campaign.name, "link": table_link(db, campaign).token,
                             "lan_address": next((a.strip() for a in settings.host_lan_ip.split(",") if a.strip()), None)}

    conn = Connection(ws=websocket, is_dm=False, name="Screen", screen_id=screen_id)
    await hub.connect(campaign_id, conn)
    await websocket.send_json(snapshot)
    await _tell_dm(campaign_id)
    try:
        await _pump(campaign_id, conn)
    except WebSocketDisconnect:
        pass
    finally:
        await hub.disconnect(campaign_id, conn)
        await _tell_dm(campaign_id)


# --- the DM ---------------------------------------------------------------------

def _all(db: Session, campaign_id: uuid.UUID) -> list[dict]:
    rows = db.scalars(select(Screen).where(Screen.campaign_id == campaign_id).order_by(Screen.created_at)).all()
    return [_out(s) for s in rows]


async def _tell_dm(campaign_id: uuid.UUID) -> None:
    with SessionLocal() as db:
        await hub.broadcast(campaign_id, {"type": "screens", "screens": _all(db, campaign_id)}, dm_only=True)


def _mine(db: Session, campaign: Campaign, screen_id: uuid.UUID) -> Screen:
    s = db.get(Screen, screen_id)
    if not s or s.campaign_id != campaign.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That screen isn't showing this table")
    return s


@router.get("/campaigns/{campaign_id}/screens", response_model=list[ScreenOut])
def list_screens(campaign: Campaign = Depends(get_owned_campaign), db: Session = Depends(get_db)):
    return _all(db, campaign.id)


@router.post("/campaigns/{campaign_id}/screens", status_code=status.HTTP_201_CREATED)
async def connect_screen(payload: ScreenConnect, campaign: Campaign = Depends(get_owned_campaign),
                         db: Session = Depends(get_db)) -> dict:
    """With a code: that TV. Without: a new screen for this computer to open itself."""
    if payload.code:
        s = db.scalar(select(Screen).where(Screen.code == clean_code(payload.code)))
        if not s:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No screen shows that code. Check the TV and type it again")
        if s.campaign_id and s.campaign_id != campaign.id:
            raise HTTPException(status.HTTP_409_CONFLICT, "Another table is using that screen")
        # The glass is the same as last week; where it looked is not.
        s.campaign_id, s.view = campaign.id, ScreenView(mode=(s.view or {}).get("mode", "fit")).model_dump()
        if payload.name:
            s.name = payload.name
        db.commit()
        return _out(s)
    s = _make(db, campaign, payload.name)
    return {**_out(s), "secret": s.secret}


@router.patch("/campaigns/{campaign_id}/screens/{screen_id}", response_model=ScreenOut)
async def update_screen(screen_id: uuid.UUID, payload: ScreenUpdate, campaign: Campaign = Depends(get_owned_campaign),
                        db: Session = Depends(get_db)):
    s = _mine(db, campaign, screen_id)
    if payload.name is not None:
        s.name = payload.name.strip()
    if payload.settings is not None:
        s.settings = {**s.settings, **payload.settings.model_dump(exclude_unset=True)}
    if payload.view is not None:
        s.view = {**s.view, **payload.view.model_dump(exclude_unset=True)}
    db.commit()
    db.refresh(s)
    msg = {"type": "screen", "screen": {"name": s.name, "settings": s.settings, "view": s.view}}
    await hub.broadcast_each(campaign.id, lambda c: msg if c.screen_id == s.id else None)
    return _out(s)


@router.delete("/campaigns/{campaign_id}/screens/{screen_id}", status_code=status.HTTP_204_NO_CONTENT)
async def disconnect_screen(screen_id: uuid.UUID, campaign: Campaign = Depends(get_owned_campaign),
                            db: Session = Depends(get_db)):
    """Take the table off that TV. It goes back to showing a code, a new one."""
    s = _mine(db, campaign, screen_id)
    s.campaign_id, s.code = None, _new_code(db)
    db.commit()
    await hub.kick(campaign.id, lambda c: c.screen_id == screen_id, {"type": "screen_off"})
    await _tell_dm(campaign.id)
