"""Cards: items, quests, spells, clues… that move around the table.

A card is in one of three places:
  - the DM's deck ("dm"): only the DM sees it;
  - the party table ("party"): every player sees it;
  - a character's pack ("seat"): that character's player sees it.
The DM sees every card, including secret rows and DM notes. A player never
receives a card they can't see, nor a secret row of one they can: the filter
lives here, in `visible_to` and `CardPublic.from_card`.
"""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import space, storage
from ..database import get_db
from ..deps import PlayerContext, get_owned_campaign, get_player_context
from ..models import Campaign, Card, PlayerSeat
from ..realtime import Connection, hub
from ..schemas import (
    CardCreate,
    CardDM,
    CardMove,
    CardPublic,
    CardUpdate,
    PlayerCardCreate,
    PlayerCardMove,
    PlayerCardUpdate,
)

router = APIRouter(tags=["cards"])


# --- who sees what -----------------------------------------------------------

def visible_to(location: str, holder: uuid.UUID | None, seat_id: uuid.UUID | None) -> bool:
    """Can the player sitting in `seat_id` (None: just watching) see a card here?"""
    if location == "party":
        return True
    return location == "seat" and seat_id is not None and holder == seat_id


def _all_cards(db: Session, campaign_id: uuid.UUID) -> list[Card]:
    return list(db.scalars(
        select(Card).where(Card.campaign_id == campaign_id).order_by(Card.sort_order, Card.created_at)
    ).all())


def cards_for(db: Session, campaign_id: uuid.UUID, *, is_dm: bool, seat_id: uuid.UUID | None) -> list[dict]:
    cards = _all_cards(db, campaign_id)
    if is_dm:
        return [CardDM.model_validate(c).model_dump(mode="json") for c in cards]
    return [CardPublic.from_card(c).model_dump(mode="json")
            for c in cards if visible_to(c.location, c.holder_seat_id, seat_id)]


async def broadcast_cards(
    db: Session, campaign_id: uuid.UUID, card: Card | None = None, *, action: str = "",
    before: tuple[str, uuid.UUID | None] | None = None, by_seat: uuid.UUID | None = None,
    title: str = "", kind: str = "",
) -> None:
    """Send every connection the cards it can see, and what just happened, if it
    may know (it could see the card before or after)."""
    cards = _all_cards(db, campaign_id)
    dm_list = [CardDM.model_validate(c).model_dump(mode="json") for c in cards]
    after = (card.location, card.holder_seat_id) if card is not None else None

    def build(conn: Connection) -> dict:
        if conn.is_dm:
            msg = {"type": "cards", "cards": dm_list}
        else:
            msg = {"type": "cards", "cards": [
                CardPublic.from_card(c).model_dump(mode="json")
                for c in cards if visible_to(c.location, c.holder_seat_id, conn.seat_id)]}
        sees = conn.is_dm or any(
            p is not None and visible_to(p[0], p[1], conn.seat_id) for p in (before, after))
        if action and sees:
            msg["event"] = {
                "action": action,
                "card_id": str(card.id) if card is not None else None,
                "title": card.title if card is not None else title,
                "kind": card.kind if card is not None else kind,
                "by_seat_id": str(by_seat) if by_seat else None,
                "from": {"location": before[0], "seat_id": str(before[1]) if before[1] else None} if before else None,
                "to": {"location": after[0], "seat_id": str(after[1]) if after[1] else None} if after else None,
            }
        return msg

    await hub.broadcast_each(campaign_id, build)


def _check_place(db: Session, campaign_id: uuid.UUID, location: str, holder: uuid.UUID | None) -> uuid.UUID | None:
    """A pack needs a character of this campaign; the deck and the table need none."""
    if location != "seat":
        return None
    seat = db.get(PlayerSeat, holder) if holder else None
    if not seat or seat.campaign_id != campaign_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose a character to give the card to")
    return seat.id


def _next_order(db: Session, campaign_id: uuid.UUID) -> int:
    return (db.scalar(select(func.max(Card.sort_order)).where(Card.campaign_id == campaign_id)) or 0) + 1


# --- the DM -------------------------------------------------------------------

def _owned_card(card_id: uuid.UUID, campaign: Campaign, db: Session) -> Card:
    card = db.get(Card, card_id)
    if not card or card.campaign_id != campaign.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Card not found")
    return card


@router.get("/campaigns/{campaign_id}/cards", response_model=list[CardDM])
def list_cards(campaign: Campaign = Depends(get_owned_campaign), db: Session = Depends(get_db)):
    return _all_cards(db, campaign.id)


@router.post("/campaigns/{campaign_id}/cards", response_model=CardDM, status_code=status.HTTP_201_CREATED)
async def create_card(payload: CardCreate, campaign: Campaign = Depends(get_owned_campaign),
                      db: Session = Depends(get_db)):
    data = payload.model_dump()
    data["fields"] = [f for f in data["fields"] if f["label"].strip() or f["value"].strip()]
    data["holder_seat_id"] = _check_place(db, campaign.id, data["location"], data["holder_seat_id"])
    ip = data["image_path"]
    if ip and (not ip.startswith(f"/media/{campaign.id}/") or ".." in ip or "\\" in ip):
        data["image_path"] = None  # only art this campaign already has
    card = Card(campaign_id=campaign.id, sort_order=_next_order(db, campaign.id), **data)
    db.add(card)
    db.commit()
    db.refresh(card)
    await broadcast_cards(db, campaign.id, card, action="new")
    return card


@router.patch("/campaigns/{campaign_id}/cards/{card_id}", response_model=CardDM)
async def update_card(card_id: uuid.UUID, payload: CardUpdate, campaign: Campaign = Depends(get_owned_campaign),
                      db: Session = Depends(get_db)):
    card = _owned_card(card_id, campaign, db)
    data = payload.model_dump(exclude_unset=True)
    if "fields" in data:
        data["fields"] = [f for f in data["fields"] if f["label"].strip() or f["value"].strip()]
    for k, v in data.items():
        setattr(card, k, v)
    db.commit()
    db.refresh(card)
    await broadcast_cards(db, campaign.id, card, action="edit")
    return card


@router.post("/campaigns/{campaign_id}/cards/{card_id}/move", response_model=CardDM)
async def move_card(card_id: uuid.UUID, payload: CardMove, campaign: Campaign = Depends(get_owned_campaign),
                    db: Session = Depends(get_db)):
    card = _owned_card(card_id, campaign, db)
    before = (card.location, card.holder_seat_id)
    card.holder_seat_id = _check_place(db, campaign.id, payload.location, payload.holder_seat_id)
    card.location = payload.location
    db.commit()
    db.refresh(card)
    await broadcast_cards(db, campaign.id, card, action="move", before=before)
    return card


@router.post("/campaigns/{campaign_id}/cards/{card_id}/duplicate", response_model=CardDM,
             status_code=status.HTTP_201_CREATED)
async def duplicate_card(card_id: uuid.UUID, campaign: Campaign = Depends(get_owned_campaign),
                         db: Session = Depends(get_db)):
    src = _owned_card(card_id, campaign, db)
    card = Card(campaign_id=campaign.id, kind=src.kind, title=src.title, tagline=src.tagline, body=src.body,
                fields=[dict(f) for f in src.fields or []], dm_notes=src.dm_notes, image_path=src.image_path,
                location="dm", sort_order=_next_order(db, campaign.id))
    db.add(card)
    db.commit()
    db.refresh(card)
    await broadcast_cards(db, campaign.id, card, action="new")
    return card


@router.put("/campaigns/{campaign_id}/cards/{card_id}/image", response_model=CardDM)
async def set_card_image(card_id: uuid.UUID, file: UploadFile = File(...),
                         campaign: Campaign = Depends(get_owned_campaign), db: Session = Depends(get_db)):
    card = _owned_card(card_id, campaign, db)
    before, card.image_path = card.image_path, storage.save_public(db, file, campaign.id)
    db.commit()
    space.forget(db, campaign.id, before, now=False)
    db.refresh(card)
    await broadcast_cards(db, campaign.id, card, action="edit")
    return card


@router.delete("/campaigns/{campaign_id}/cards/{card_id}/image", response_model=CardDM)
async def clear_card_image(card_id: uuid.UUID, campaign: Campaign = Depends(get_owned_campaign),
                           db: Session = Depends(get_db)):
    card = _owned_card(card_id, campaign, db)
    before, card.image_path = card.image_path, None
    db.commit()
    space.forget(db, campaign.id, before, now=False)
    db.refresh(card)
    await broadcast_cards(db, campaign.id, card, action="edit")
    return card


@router.delete("/campaigns/{campaign_id}/cards/{card_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_card(card_id: uuid.UUID, campaign: Campaign = Depends(get_owned_campaign),
                      db: Session = Depends(get_db)):
    card = _owned_card(card_id, campaign, db)
    before, title, kind = (card.location, card.holder_seat_id), card.title, card.kind
    picture = card.image_path
    db.delete(card)
    db.commit()
    space.forget(db, campaign.id, picture, now=False)
    await broadcast_cards(db, campaign.id, None, action="delete", before=before, title=title, kind=kind)


# --- players --------------------------------------------------------------------

def _my_seat(db: Session, ctx: PlayerContext, claim_token: str | None) -> uuid.UUID | None:
    if claim_token:
        seat = db.scalar(select(PlayerSeat).where(
            PlayerSeat.campaign_id == ctx.campaign.id, PlayerSeat.claim_token == claim_token))
        if seat:
            return seat.id
    return ctx.seat_id


def _need_seat(db: Session, ctx: PlayerContext, claim_token: str | None) -> uuid.UUID:
    seat = _my_seat(db, ctx, claim_token)
    if not seat:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pick your character first")
    return seat


def _visible_card(db: Session, ctx: PlayerContext, card_id: uuid.UUID, seat: uuid.UUID | None) -> Card:
    """A card this player can see, or 404: never confirm that a hidden card exists."""
    card = db.get(Card, card_id)
    if not card or card.campaign_id != ctx.campaign.id or not visible_to(card.location, card.holder_seat_id, seat):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Card not found")
    return card


def _player_fields(fields) -> list[dict]:
    # a player's card has nothing hidden from its own player
    return [{**f, "secret": False} for f in fields if f["label"].strip() or f["value"].strip()]


@router.get("/play/cards", response_model=list[CardPublic])
def player_cards(ctx: PlayerContext = Depends(get_player_context), claim_token: str | None = Query(default=None),
                 db: Session = Depends(get_db)):
    return cards_for(db, ctx.campaign.id, is_dm=False, seat_id=_my_seat(db, ctx, claim_token))


@router.post("/play/cards", response_model=CardPublic, status_code=status.HTTP_201_CREATED)
async def player_create_card(payload: PlayerCardCreate, ctx: PlayerContext = Depends(get_player_context),
                             claim_token: str | None = Query(default=None), db: Session = Depends(get_db)):
    seat = _need_seat(db, ctx, claim_token)
    data = payload.model_dump()
    data["fields"] = _player_fields(data["fields"])
    card = Card(campaign_id=ctx.campaign.id, location="seat", holder_seat_id=seat, created_by_seat_id=seat,
                sort_order=_next_order(db, ctx.campaign.id), **data)
    db.add(card)
    db.commit()
    db.refresh(card)
    await broadcast_cards(db, ctx.campaign.id, card, action="new", by_seat=seat)
    return CardPublic.from_card(card)


def _made_by_me(card: Card, seat: uuid.UUID) -> None:
    if card.created_by_seat_id != seat:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the player who made this card can change it")


@router.patch("/play/cards/{card_id}", response_model=CardPublic)
async def player_update_card(card_id: uuid.UUID, payload: PlayerCardUpdate,
                             ctx: PlayerContext = Depends(get_player_context),
                             claim_token: str | None = Query(default=None), db: Session = Depends(get_db)):
    seat = _need_seat(db, ctx, claim_token)
    card = _visible_card(db, ctx, card_id, seat)
    _made_by_me(card, seat)
    data = payload.model_dump(exclude_unset=True)
    if "fields" in data:
        data["fields"] = _player_fields(data["fields"])
    for k, v in data.items():
        setattr(card, k, v)
    db.commit()
    db.refresh(card)
    await broadcast_cards(db, ctx.campaign.id, card, action="edit", by_seat=seat)
    return CardPublic.from_card(card)


@router.put("/play/cards/{card_id}/image", response_model=CardPublic)
async def player_card_image(card_id: uuid.UUID, file: UploadFile = File(...),
                            ctx: PlayerContext = Depends(get_player_context),
                            claim_token: str | None = Query(default=None), db: Session = Depends(get_db)):
    seat = _need_seat(db, ctx, claim_token)
    card = _visible_card(db, ctx, card_id, seat)
    _made_by_me(card, seat)
    before, card.image_path = card.image_path, storage.save_public(db, file, ctx.campaign.id, player=True)
    db.commit()
    space.forget(db, ctx.campaign.id, before, now=False)
    db.refresh(card)
    await broadcast_cards(db, ctx.campaign.id, card, action="edit", by_seat=seat)
    return CardPublic.from_card(card)


@router.post("/play/cards/{card_id}/move", response_model=CardPublic)
async def player_move_card(card_id: uuid.UUID, payload: PlayerCardMove,
                           ctx: PlayerContext = Depends(get_player_context),
                           claim_token: str | None = Query(default=None), db: Session = Depends(get_db)):
    """Take a card from the party table; with one you carry: give it to another
    character, put it on the table, or hand it back to the DM (a potion drunk)."""
    seat = _need_seat(db, ctx, claim_token)
    card = _visible_card(db, ctx, card_id, seat)
    before = (card.location, card.holder_seat_id)
    mine = card.location == "seat" and card.holder_seat_id == seat
    if payload.to == "me":
        if card.location != "party":
            raise HTTPException(status.HTTP_409_CONFLICT, "Only cards on the party table can be taken")
        card.location, card.holder_seat_id = "seat", seat
    elif payload.to == "dm":
        if not mine:
            raise HTTPException(status.HTTP_409_CONFLICT, "You can only hand back a card you carry")
        card.location, card.holder_seat_id = "dm", None
    elif payload.to == "party":
        if not mine:
            raise HTTPException(status.HTTP_409_CONFLICT, "You can only share a card you carry")
        card.location, card.holder_seat_id = "party", None
    else:
        if not mine:
            raise HTTPException(status.HTTP_409_CONFLICT, "You can only give a card you carry")
        card.holder_seat_id = _check_place(db, ctx.campaign.id, "seat", payload.seat_id)
    db.commit()
    db.refresh(card)
    await broadcast_cards(db, ctx.campaign.id, card, action="move", before=before, by_seat=seat)
    return CardPublic.from_card(card)


@router.delete("/play/cards/{card_id}", status_code=status.HTTP_204_NO_CONTENT)
async def player_delete_card(card_id: uuid.UUID, ctx: PlayerContext = Depends(get_player_context),
                             claim_token: str | None = Query(default=None), db: Session = Depends(get_db)):
    seat = _need_seat(db, ctx, claim_token)
    card = _visible_card(db, ctx, card_id, seat)
    _made_by_me(card, seat)
    before, title, kind = (card.location, card.holder_seat_id), card.title, card.kind
    picture = card.image_path
    db.delete(card)
    db.commit()
    space.forget(db, ctx.campaign.id, picture, now=False)
    await broadcast_cards(db, ctx.campaign.id, None, action="delete", before=before, by_seat=seat,
                          title=title, kind=kind)
