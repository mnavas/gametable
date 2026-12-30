"""Live table sync over WebSocket.

Two entry points share one hub per campaign:
  /ws/dm?campaign_id=...&token=<jwt>     — full-trust DM channel
  /ws/player?share_token=...             — player channel, public events only

Incoming messages from a player are validated against their permissions before
being applied/rebroadcast (e.g. a player may move only their own token). This
file wires the transport; message handlers are intentionally thin stubs to be
filled as the map/token endpoints land (see TODO markers).
"""
from __future__ import annotations

import math
import time
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from sqlalchemy.orm import Session

from ..database import SessionLocal
from ..house import can_seat
from ..space import used_now
from ..models import Campaign, GalleryImage, Map, PlayerSeat, ShareLink, Token
from ..realtime import Connection, hub
from ..schemas import GalleryImageOut, MapDM, MapPublic, TokenDM
from ..deps import user_from_token
from ..visible import public_tokens, push_tokens

from .cards import cards_for
from .combat import broadcast_combat, dm_combat, public_combat

router = APIRouter(tags=["realtime"])


def build_snapshot(db: Session, campaign: Campaign, is_dm: bool) -> dict:
    """Role-filtered 'here is the current board' message sent right after connect.

    Uses the same filtering as live events, so a reconnecting player can never
    see more than they could live (no hidden tokens, revealed fog only).
    """
    data: dict = {"type": "state", "map": None, "tokens": [], "active_image": None}

    if campaign.active_map_id:
        m = db.get(Map, campaign.active_map_id)
        if m:
            if is_dm:
                data["map"] = MapDM.model_validate(m).model_dump(mode="json")
                toks = db.scalars(select(Token).where(Token.map_id == m.id).order_by(Token.z_index)).all()
                data["tokens"] = [TokenDM.model_validate(t).model_dump(mode="json") for t in toks]
            else:
                mp = MapPublic.model_validate(m).model_dump(mode="json")
                mp["fog"] = {"revealed": (m.fog or {}).get("revealed", [])}
                data["map"] = mp
                data["tokens"] = public_tokens(db, m)

    if campaign.active_image_id:
        img = db.get(GalleryImage, campaign.active_image_id)
        if img:
            data["active_image"] = GalleryImageOut.model_validate(img).model_dump(mode="json")

    return data


@router.websocket("/ws/dm")
async def dm_socket(websocket: WebSocket, campaign_id: uuid.UUID, token: str = Query(...)):
    with SessionLocal() as db:
        user = user_from_token(db, token)
        campaign = db.get(Campaign, campaign_id)
        if not user or not campaign or campaign.owner_id != user.id:
            await websocket.close(code=4403)
            return
        dm_name = user.display_name
        snapshot = build_snapshot(db, campaign, is_dm=True)
        snapshot["cards"] = cards_for(db, campaign.id, is_dm=True, seat_id=None)
        snapshot["combat"] = dm_combat(db, campaign)

    conn = Connection(ws=websocket, is_dm=True, name=dm_name, color="#f0c060")
    await hub.connect(campaign_id, conn)
    _note_use(campaign_id)
    await websocket.send_json(snapshot)
    await hub.broadcast_presence(campaign_id)
    try:
        await _pump(campaign_id, conn)
    except WebSocketDisconnect:
        pass
    finally:
        _note_use(campaign_id)
        await hub.disconnect(campaign_id, conn)
        await hub.broadcast_presence(campaign_id)


@router.websocket("/ws/player")
async def player_socket(
    websocket: WebSocket, share_token: str = Query(...), claim_token: str | None = Query(default=None)
):
    with SessionLocal() as db:
        link = db.scalar(select(ShareLink).where(ShareLink.token == share_token))
        if not link or link.revoked:
            await websocket.close(code=4404)
            return
        if link.expires_at and link.expires_at < datetime.now(timezone.utc):
            await websocket.close(code=4410)
            return
        if not can_seat(db, db.get(Campaign, link.campaign_id)):
            await websocket.close(code=4423)
            return
        campaign_id, link_id = link.campaign_id, link.id
        seat_id = link.seat_id
        seat_name = None
        # A seat claimed over the shared link (picked a character) wins over the link's seat.
        if claim_token:
            claimed = db.scalar(
                select(PlayerSeat).where(
                    PlayerSeat.campaign_id == campaign_id, PlayerSeat.claim_token == claim_token
                )
            )
            if claimed:
                seat_id = claimed.id
        seat_color = None
        if seat_id:
            seat = db.get(PlayerSeat, seat_id)
            seat_name = seat.name if seat else None
            seat_color = seat.color if seat else None
        campaign = db.get(Campaign, campaign_id)
        snapshot = build_snapshot(db, campaign, is_dm=False)
        snapshot["cards"] = cards_for(db, campaign.id, is_dm=False, seat_id=seat_id)
        snapshot["combat"] = public_combat(db, campaign)

    conn = Connection(ws=websocket, is_dm=False, seat_id=seat_id, name=seat_name or "Player",
                      color=seat_color or "#8aa0ff", link_id=link_id)
    await hub.connect(campaign_id, conn)
    _note_use(campaign_id)
    await websocket.send_json(snapshot)
    await hub.broadcast_presence(campaign_id)
    try:
        await _pump(campaign_id, conn)
    except WebSocketDisconnect:
        pass
    finally:
        _note_use(campaign_id)
        await hub.disconnect(campaign_id, conn)
        await hub.broadcast_presence(campaign_id)


def _note_use(campaign_id: uuid.UUID) -> None:
    """When was this last used? Opened: its DM is in. Played: the DM and somebody else."""
    here = {v["is_dm"] for v in hub.presence(campaign_id)}
    with SessionLocal() as db:
        used_now(db, campaign_id, opened=True in here, played=len(here) == 2)


async def _pump(campaign_id: uuid.UUID, conn: Connection) -> None:
    """Receive client messages and route them. See WEBSOCKET_PROTOCOL.md."""
    while True:
        msg = await conn.ws.receive_json()
        if not isinstance(msg, dict):
            continue
        mtype = msg.get("type")

        if conn.screen_id:  # a TV only tells which part of the map it shows
            if mtype == "screen_rect":
                rect = msg.get("rect")
                try:
                    conn.rect = {k: float(rect[k]) for k in ("x", "y", "w", "h")}
                except (TypeError, KeyError, ValueError):
                    conn.rect = None
                if conn.rect and not all(math.isfinite(v) for v in conn.rect.values()):
                    conn.rect = None
                await hub.broadcast(campaign_id, {"type": "screen_rect", "id": str(conn.screen_id), "rect": conn.rect},
                                    dm_only=True)
            continue

        if mtype == "ping":
            # "Look here": a short-lived marker on the map for everyone, in the
            # sender's colour. The DM can also pull every player's view to it.
            try:
                x, y = float(msg.get("x")), float(msg.get("y"))
            except (TypeError, ValueError):
                continue
            now = time.monotonic()
            if now - conn.last_ping < 0.35 or not (math.isfinite(x) and math.isfinite(y)):
                continue  # a held-down key or a flood: drop it
            conn.last_ping = now
            await hub.broadcast(campaign_id, {
                "type": "ping", "x": x, "y": y, "name": conn.name, "color": conn.color,
                "is_dm": conn.is_dm, "lead": bool(msg.get("lead")) and conn.is_dm,
            })

        elif mtype == "presence":
            # A viewer set their display name / color.
            name = msg.get("name")
            if isinstance(name, str) and name.strip():
                conn.name = name.strip()[:120]
            color = msg.get("color")
            if isinstance(color, str):
                conn.color = color[:32]
            await hub.broadcast_presence(campaign_id)

        elif mtype == "token_move":
            await _handle_token_move(campaign_id, conn, msg)

        # Other inbound types (fog_update, token_create/delete) are DM-only and go
        # through the REST routers, which persist and then broadcast. The socket
        # accepts only the live-drag + ping fast paths here.


async def _handle_token_move(campaign_id: uuid.UUID, conn: Connection, msg: dict) -> None:
    """Persist a drag and rebroadcast, enforcing player permissions."""
    raw_id = msg.get("token_id")
    x, y = msg.get("x"), msg.get("y")
    if raw_id is None or x is None or y is None:
        return
    try:
        token_id = uuid.UUID(str(raw_id))
    except ValueError:
        return

    with SessionLocal() as db:
        token = db.get(Token, token_id)
        if not token:
            return
        m = db.get(Map, token.map_id)
        if not m or m.campaign_id != campaign_id:
            return  # token isn't in this campaign

        # Authorization: a player may move only their own, unlocked token.
        if not conn.is_dm:
            if token.locked or token.owner_seat_id is None or token.owner_seat_id != conn.seat_id:
                return

        try:
            x, y = float(x), float(y)
        except (TypeError, ValueError):
            return
        if not (abs(x) <= 1e6 and abs(y) <= 1e6):  # also stops NaN, which would blank every map
            return
        token.x, token.y = x, y
        db.commit()
        db.refresh(token)
        await push_tokens(db, m, {"type": "token_move", "token": TokenDM.model_validate(token).model_dump(mode="json")})
        campaign = db.get(Campaign, campaign_id)
        if campaign and campaign.combat:
            await broadcast_combat(db, campaign)
