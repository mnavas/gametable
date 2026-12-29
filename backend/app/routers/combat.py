"""Combat: the turn order, whose turn it is, and the round.

The state lives on the campaign (`Campaign.combat`), set by the DM. Players get
a filtered copy: entries for hidden tokens, and entries the DM marked hidden
(a lair action), are left out, and when one of those is acting players only
learn that "the DM" is taking a turn. Players can roll their own initiative.
"""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import PlayerContext, get_owned_campaign, get_player_context
from ..models import Campaign, DiceRoll, Map, PlayerSeat, Token
from ..realtime import hub
from ..schemas import CombatState, DiceRollOut, InitiativeRoll
from ..security import roll_formula
from ..visible import token_visible

router = APIRouter(tags=["combat"])


def _tokens(db: Session, campaign_id: uuid.UUID, ids: list) -> dict[str, Token]:
    ids = [uuid.UUID(str(i)) for i in ids if i]
    if not ids:
        return {}
    rows = db.scalars(select(Token).join(Map, Token.map_id == Map.id)
                      .where(Map.campaign_id == campaign_id, Token.id.in_(ids))).all()
    return {str(t.id): t for t in rows}


def sort_entries(state: dict) -> dict:
    """Highest initiative first (no roll yet: last), ties by bonus. The turn
    stays with whoever had it."""
    entries = state.get("entries") or []
    turn = state.get("turn", 0)
    current = entries[turn]["id"] if 0 <= turn < len(entries) else None
    entries = sorted(entries, key=lambda e: (e.get("init") is None, -(e.get("init") or 0), -(e.get("bonus") or 0)))
    state["entries"] = entries
    state["turn"] = next((i for i, e in enumerate(entries) if e["id"] == current), 0)
    return state


def public_combat(db: Session, campaign: Campaign) -> dict | None:
    """What players may know about the fight."""
    state = campaign.combat
    if not state:
        return None
    entries = state.get("entries") or []
    toks = _tokens(db, campaign.id, [e.get("token_id") for e in entries])
    visible = []
    for e in entries:
        t = toks.get(str(e.get("token_id"))) if e.get("token_id") else None
        if e.get("hidden") or (e.get("token_id") and (t is None or not token_visible(t, t.map))):
            continue
        visible.append({"id": e["id"], "name": e.get("name") or (t.label if t else ""), "init": e.get("init"),
                        "token_id": e.get("token_id"), "owner_seat_id": str(t.owner_seat_id) if t and t.owner_seat_id else None})
    turn = state.get("turn", 0)
    current = entries[turn]["id"] if 0 <= turn < len(entries) else None
    shown = any(v["id"] == current for v in visible)
    return {"round": state.get("round", 1), "entries": visible,
            "current_id": current if shown else None, "hidden_turn": bool(current) and not shown}


def dm_combat(db: Session, campaign: Campaign) -> dict | None:
    """The DM's copy, with each entry's token owner (to know who rolls for themselves)."""
    state = campaign.combat
    if not state:
        return None
    toks = _tokens(db, campaign.id, [e.get("token_id") for e in state.get("entries") or []])
    entries = []
    for e in state.get("entries") or []:
        t = toks.get(str(e.get("token_id"))) if e.get("token_id") else None
        entries.append({**e, "owner_seat_id": str(t.owner_seat_id) if t and t.owner_seat_id else None,
                        "gone": bool(e.get("token_id")) and t is None})
    return {**state, "entries": entries}


async def broadcast_combat(db: Session, campaign: Campaign) -> None:
    await hub.broadcast(
        campaign.id,
        {"type": "combat", "combat": dm_combat(db, campaign)},
        player_payload={"type": "combat", "combat": public_combat(db, campaign)},
    )


# --- the DM ---------------------------------------------------------------------

@router.get("/campaigns/{campaign_id}/combat")
def get_combat(campaign: Campaign = Depends(get_owned_campaign), db: Session = Depends(get_db)):
    return dm_combat(db, campaign)


@router.put("/campaigns/{campaign_id}/combat")
async def set_combat(payload: CombatState, campaign: Campaign = Depends(get_owned_campaign),
                     db: Session = Depends(get_db)):
    """Start the fight, or change it: the order, a roll, next turn, a new round."""
    state = payload.model_dump(mode="json")
    if len({e["id"] for e in state["entries"]}) != len(state["entries"]):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Two entries share an id")
    if state["entries"]:
        state["turn"] = min(state["turn"], len(state["entries"]) - 1)
    else:
        state["turn"] = 0
    campaign.combat = state
    db.commit()
    await broadcast_combat(db, campaign)
    return dm_combat(db, campaign)


@router.delete("/campaigns/{campaign_id}/combat", status_code=status.HTTP_204_NO_CONTENT)
async def end_combat(campaign: Campaign = Depends(get_owned_campaign), db: Session = Depends(get_db)):
    campaign.combat = None
    db.commit()
    await broadcast_combat(db, campaign)


# --- players --------------------------------------------------------------------

@router.get("/play/combat")
def player_combat(ctx: PlayerContext = Depends(get_player_context), db: Session = Depends(get_db)):
    return public_combat(db, ctx.campaign)


@router.post("/play/combat/initiative")
async def roll_initiative(payload: InitiativeRoll, ctx: PlayerContext = Depends(get_player_context),
                          claim_token: str | None = Query(default=None), db: Session = Depends(get_db)):
    """Roll d20 + bonus for your character's place in the order. The roll is a
    normal, public dice roll, so the table sees it."""
    seat = None
    if claim_token:
        seat = db.scalar(select(PlayerSeat).where(PlayerSeat.campaign_id == ctx.campaign.id,
                                                  PlayerSeat.claim_token == claim_token))
    seat_id = seat.id if seat else ctx.seat_id
    if not seat_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pick your character first")
    state = ctx.campaign.combat
    if not state:
        raise HTTPException(status.HTTP_409_CONFLICT, "There's no fight going on")
    toks = _tokens(db, ctx.campaign.id, [e.get("token_id") for e in state.get("entries") or []])
    mine = [e for e in state["entries"]
            if e.get("token_id") and (t := toks.get(str(e["token_id"]))) and t.owner_seat_id == seat_id]
    if not mine:
        raise HTTPException(status.HTTP_409_CONFLICT, "Your character isn't in this fight")

    b = payload.bonus
    formula = f"1d20{'+' if b >= 0 else '-'}{abs(b)}" if b else "1d20"
    detail = roll_formula(formula)
    detail["label"] = "Initiative"
    name = seat.claimed_by if seat and seat.claimed_by else (seat.name if seat else "Player")
    roll = DiceRoll(campaign_id=ctx.campaign.id, roller_type="player", roller_name=name, seat_id=seat_id,
                    formula=formula, detail=detail, total=detail["total"], visibility="public")
    db.add(roll)
    new = {**state, "entries": [
        {**e, "init": detail["total"], "bonus": b} if e in mine else e for e in state["entries"]]}
    ctx.campaign.combat = sort_entries(new)
    db.commit()
    db.refresh(roll)
    await hub.broadcast(ctx.campaign.id, {"type": "dice_roll", "roll": DiceRollOut.model_validate(roll).model_dump(mode="json")})
    await broadcast_combat(db, ctx.campaign)
    return {"total": detail["total"], "combat": public_combat(db, ctx.campaign)}
