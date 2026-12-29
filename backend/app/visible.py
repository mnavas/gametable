"""Which tokens players may know about.

A token reaches players (phones and TVs) only when the DM hasn't hidden it AND it
stands somewhere revealed: a goblin waiting under the fog must not travel to a
player's phone, where anybody curious could find it. The party's own tokens
always show, so nobody loses their character in the dark.
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Campaign, Map, Token
from .realtime import hub
from .schemas import TokenPublic


def token_visible(t: Token, m: Map) -> bool:
    if t.hidden_from_players:
        return False
    if t.owner_seat_id is not None:
        return True
    # Half its body: a dragon looking round the corner shows, one brushing the edge doesn't.
    r = max(0.25, t.size or 1) * (m.grid_size or 70) / 4
    return any(
        t.x + r > s["x"] and t.x - r < s["x"] + s["w"] and t.y + r > s["y"] and t.y - r < s["y"] + s["h"]
        for s in (m.fog or {}).get("revealed", []) if isinstance(s, dict) and {"x", "y", "w", "h"} <= s.keys()
    )


def visible_tokens(db: Session, m: Map) -> list[Token]:
    rows = db.scalars(select(Token).where(Token.map_id == m.id).order_by(Token.z_index, Token.created_at)).all()
    return [t for t in rows if token_visible(t, m)]


def public_tokens(db: Session, m: Map) -> list[dict]:
    return [TokenPublic.model_validate(t).model_dump(mode="json") for t in visible_tokens(db, m)]


async def push_tokens(db: Session, m: Map, dm_event: dict | None) -> None:
    """After anything about a map's tokens or fog changes: the DM gets the change,
    players get the whole list they may see. Nothing is ever sent to hide it later."""
    campaign = db.get(Campaign, m.campaign_id)
    on_table = campaign and campaign.active_map_id == m.id
    await hub.broadcast(
        m.campaign_id, dm_event, dm_only=not on_table,
        player_payload={"type": "tokens", "map_id": str(m.id), "tokens": public_tokens(db, m)} if on_table else None,
    )
