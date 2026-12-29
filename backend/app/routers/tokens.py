"""Tokens: place, move, update, delete — with role-filtered live events."""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import PlayerContext, get_owned_map, get_owned_token, get_player_context
from ..models import Campaign, Creature, Map, PlayerSeat, Token
from ..schemas import TokenCreate, TokenDM, TokenPublic, TokenStatus, TokenUpdate
from ..visible import push_tokens
from .combat import broadcast_combat
from .player import broadcast_seats

router = APIRouter(tags=["tokens"])
_MAY_BE_EMPTY = {"border_color", "owner_seat_id", "hp", "hp_max"}


def _ensure_seat_for_player(db: Session, token: Token, campaign_id) -> bool:
    """A placed player-character becomes a claimable seat, so players can pick it.

    Reuses an existing seat of the same name (idempotent on re-placement). Returns
    True if a new seat was created. Caller commits.
    """
    if token.owner_seat_id is not None or not token.creature_id:
        return False
    cr = db.get(Creature, token.creature_id)
    if not cr or cr.type != "player":
        return False
    seat = db.scalar(
        select(PlayerSeat).where(PlayerSeat.campaign_id == campaign_id, PlayerSeat.name == cr.name)
    )
    created = False
    if not seat:
        seat = PlayerSeat(campaign_id=campaign_id, name=cr.name[:120], color=token.color or "#3366cc")
        db.add(seat)
        db.flush()
        created = True
    token.owner_seat_id = seat.id
    return created


async def _broadcast_upsert(db: Session, token: Token) -> None:
    """The DM gets the full token; players the list of tokens they may see."""
    m = db.get(Map, token.map_id)
    if m:
        await push_tokens(db, m, {"type": "token_upsert", "token": TokenDM.model_validate(token).model_dump(mode="json")})


@router.get("/maps/{map_id}/tokens", response_model=list[TokenDM])
def list_tokens(m: Map = Depends(get_owned_map), db: Session = Depends(get_db)):
    return db.scalars(select(Token).where(Token.map_id == m.id).order_by(Token.z_index)).all()


@router.post("/maps/{map_id}/tokens", response_model=TokenDM, status_code=status.HTTP_201_CREATED)
async def create_token(
    payload: TokenCreate, m: Map = Depends(get_owned_map), db: Session = Depends(get_db)
):
    token = Token(map_id=m.id, **payload.model_dump())
    db.add(token)
    db.flush()
    seat_created = _ensure_seat_for_player(db, token, m.campaign_id)
    db.commit()
    db.refresh(token)
    await _broadcast_upsert(db, token)
    if seat_created:
        await broadcast_seats(m.campaign_id, db)
    return token


@router.patch("/tokens/{token_id}", response_model=TokenDM)
async def update_token(
    payload: TokenUpdate, token: Token = Depends(get_owned_token), db: Session = Depends(get_db)
):
    was_hidden = token.hidden_from_players
    for key, value in payload.model_dump(exclude_unset=True).items():
        if value is None and key not in _MAY_BE_EMPTY:
            continue
        setattr(token, key, value)
    db.commit()
    db.refresh(token)

    m = db.get(Map, token.map_id)
    await _broadcast_upsert(db, token)
    # Hiding or revealing a token in the fight changes the order players see.
    if m and (was_hidden != token.hidden_from_players or "x" in payload.model_fields_set):
        campaign = db.get(Campaign, m.campaign_id)
        if campaign and campaign.combat:
            await broadcast_combat(db, campaign)
    return token


@router.post("/play/tokens/{token_id}/status", response_model=TokenPublic)
async def player_token_status(
    token_id: uuid.UUID, payload: TokenStatus, ctx: PlayerContext = Depends(get_player_context),
    claim_token: str | None = Query(default=None), db: Session = Depends(get_db),
):
    """A player sets their own character's hit points and conditions."""
    seat_id = ctx.seat_id
    if claim_token:
        seat = db.scalar(select(PlayerSeat).where(PlayerSeat.campaign_id == ctx.campaign.id,
                                                  PlayerSeat.claim_token == claim_token))
        seat_id = seat.id if seat else seat_id
    token = db.get(Token, token_id)
    m = db.get(Map, token.map_id) if token else None
    if not token or not m or m.campaign_id != ctx.campaign.id or token.hidden_from_players:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Token not found")
    if not seat_id or token.owner_seat_id != seat_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only change your own character")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(token, key, value)
    db.commit()
    db.refresh(token)
    await _broadcast_upsert(db, token)
    return TokenPublic.model_validate(token)


@router.delete("/tokens/{token_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_token(token: Token = Depends(get_owned_token), db: Session = Depends(get_db)):
    m = db.get(Map, token.map_id)
    campaign_id = m.campaign_id if m else None
    token_id = str(token.id)
    db.delete(token)
    db.commit()
    if m and campaign_id:
        await push_tokens(db, m, {"type": "token_delete", "token_id": token_id})
        campaign = db.get(Campaign, campaign_id)
        if campaign and campaign.combat:
            await broadcast_combat(db, campaign)
