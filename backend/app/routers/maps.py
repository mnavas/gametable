"""Maps: upload, grid config, fog of war."""
from __future__ import annotations


from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import fog as fogmod
from .. import space, storage
from ..database import get_db
from ..deps import get_owned_campaign, get_owned_map
from ..models import Campaign, Map
from ..realtime import hub
from ..schemas import FogUpdate, MapDM, MapUpdate
from ..visible import push_tokens
from .combat import broadcast_combat

router = APIRouter(tags=["maps"])


@router.get("/campaigns/{campaign_id}/maps", response_model=list[MapDM])
def list_maps(campaign: Campaign = Depends(get_owned_campaign), db: Session = Depends(get_db)):
    return db.scalars(
        select(Map).where(Map.campaign_id == campaign.id).order_by(Map.sort_order, Map.created_at)
    ).all()


@router.post("/campaigns/{campaign_id}/maps", response_model=MapDM, status_code=status.HTTP_201_CREATED)
def create_map(
    name: str = Form(...),
    width: int = Form(0),
    height: int = Form(0),
    file: UploadFile = File(...),
    campaign: Campaign = Depends(get_owned_campaign),
    db: Session = Depends(get_db),
):
    image_path = storage.save_public(db, file, campaign.id)
    m = Map(campaign_id=campaign.id, name=name, image_path=image_path, width=width, height=height)
    db.add(m)
    db.commit()
    db.refresh(m)
    return m


@router.get("/maps/{map_id}", response_model=MapDM)
def get_map(m: Map = Depends(get_owned_map)):
    return m


@router.patch("/maps/{map_id}", response_model=MapDM)
async def update_map(payload: MapUpdate, m: Map = Depends(get_owned_map), db: Session = Depends(get_db)):
    for key, value in payload.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(m, key, value)
    db.commit()
    db.refresh(m)
    campaign = db.get(Campaign, m.campaign_id)
    if campaign and campaign.active_map_id == m.id:
        grid = {k: getattr(m, k) for k in ("name", "grid_type", "grid_size", "grid_offset_x", "grid_offset_y",
                                           "grid_color", "unit_per_cell")}
        await hub.broadcast(m.campaign_id, {"type": "map_update", "map_id": str(m.id), "map": grid})
        await push_tokens(db, m, None)  # a bigger square can bring a token out of the fog
    return m


@router.delete("/maps/{map_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_map(m: Map = Depends(get_owned_map), db: Session = Depends(get_db)):
    cid, campaign = m.campaign_id, db.get(Campaign, m.campaign_id)
    on_table, picture = campaign and campaign.active_map_id == m.id, m.image_path
    db.delete(m)
    db.commit()
    space.forget(db, cid, picture)
    if on_table:
        await hub.broadcast(cid, {"type": "active_map", "map_id": None})


@router.post("/maps/{map_id}/fog", response_model=MapDM)
async def update_fog(payload: FogUpdate, m: Map = Depends(get_owned_map), db: Session = Depends(get_db)):
    """Change the fog. Fog is the list of revealed rects (see app/fog.py).

    ops: 'reveal' adds a rect; 'hide' covers a rect again (subtracted from the
    revealed rects, so players see it straight away); 'reset' covers the whole
    map; 'set' replaces the revealed list (``shape={"revealed": [...]}``) —
    used by the DM client's undo.
    """
    fog_state = dict(m.fog or {})
    revealed = fogmod.clean_list(fog_state.get("revealed", []))
    # Fold in "hidden" shapes stored by older versions, which players never saw.
    for legacy in fogmod.clean_list(fog_state.get("hidden", [])):
        revealed = fogmod.cover(revealed, legacy)

    shape = fogmod.clean_rect(payload.shape) if payload.op in ("reveal", "hide") else None
    if payload.op == "reveal" and shape:
        revealed.append(shape)
    elif payload.op == "hide" and shape:
        revealed = fogmod.cover(revealed, shape)
    elif payload.op == "reset":
        revealed = []
    elif payload.op == "set" and isinstance(payload.shape, dict):
        revealed = fogmod.clean_list(payload.shape.get("revealed"))
    else:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Invalid fog op/shape")

    if len(revealed) > fogmod.MAX_SHAPES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Too many fog shapes — reset the fog")
    m.fog = {"revealed": revealed, "hidden": []}
    db.commit()
    db.refresh(m)

    # Broadcast only if this is the scene players currently see.
    campaign = db.get(Campaign, m.campaign_id)
    if campaign and campaign.active_map_id == m.id:
        # DM gets full fog; players get only the revealed set.
        await hub.broadcast(
            m.campaign_id,
            {"type": "fog", "map_id": str(m.id), "fog": m.fog},
            player_payload={"type": "fog", "map_id": str(m.id), "fog": {"revealed": revealed}},
        )
        await push_tokens(db, m, None)
        if campaign.combat:
            await broadcast_combat(db, campaign)
    return m
