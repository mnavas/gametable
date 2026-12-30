"""Looking after the server: how full it is, who stopped coming, and making room.

The house sees names, dates and sizes. It reads what is inside a campaign only if it
downloads a copy. Nothing is ever removed without somebody pressing a button.
"""
from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import space, storage
from ..database import get_db
from ..deps import get_admin, get_current_user
from ..house import get_house
from ..models import Campaign, HouseSetting, User
from ..realtime import hub
from .bundle import zip_response

router = APIRouter(tags=["space"])


def _iso(d: datetime | None) -> str | None:
    return d.isoformat() if d else None


@router.get("/house/space")
def house_space(db: Session = Depends(get_db), _=Depends(get_admin)) -> dict:
    total, free = space.disk()
    since = db.get(HouseSetting, "visits_since")
    shelf = space.shelf_bytes()
    camps: dict[uuid.UUID, list[dict]] = {}
    for c in db.scalars(select(Campaign).order_by(Campaign.created_at)):
        camps.setdefault(c.owner_id, []).append({
            "id": str(c.id), "name": c.name, "bytes": space.campaign_bytes(c.id), "created_at": _iso(c.created_at),
            "last_opened": _iso(c.last_opened), "last_played": _iso(c.last_played), "in_use": bool(hub.presence(c.id)),
        })
    dms = []
    for u in db.scalars(select(User).where(User.status != "pending")):
        mine, on_shelf = camps.get(u.id, []), shelf.get(str(u.id), 0)
        dms.append({"id": str(u.id), "last_seen": _iso(u.last_seen), "space_mb": u.space_mb,
                    "limit_mb": space.limit_mb(db, u), "shelf_bytes": on_shelf,
                    "bytes": sum(c["bytes"] for c in mine) + on_shelf, "campaigns": mine})
    old = [os.path.getsize(p) for p in space.all_leftovers(db)]
    return {"disk_total": total, "disk_free": free, "low": free < space.LOW,
            "used": sum(c["bytes"] for cs in camps.values() for c in cs) + sum(shelf.values()), "space_mb": get_house(db)["space_mb"],
            "visits_since": since.value if since else None,
            "leftovers": {"files": len(old), "bytes": sum(old)}, "dms": dms}


@router.post("/house/space/clean")
def clean(db: Session = Depends(get_db), _=Depends(get_admin)) -> dict:
    """Pictures of maps and cards that were already deleted."""
    freed = 0
    for p in space.all_leftovers(db):
        try:
            n = os.path.getsize(p)
            os.remove(p)
            freed += n
        except OSError:
            continue
    return {"bytes": freed}


def _any_campaign(db: Session, campaign_id: uuid.UUID) -> Campaign:
    c = db.get(Campaign, campaign_id)
    if not c:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Campaign not found")
    return c


@router.get("/house/campaigns/{campaign_id}/export")
def house_export(campaign_id: uuid.UUID, db: Session = Depends(get_db), _=Depends(get_admin)) -> Response:
    """A copy to keep before removing it. The DM can import it again, here or anywhere."""
    return zip_response(db, _any_campaign(db, campaign_id))


@router.delete("/house/campaigns/{campaign_id}", status_code=status.HTTP_204_NO_CONTENT)
async def house_remove(campaign_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_admin)):
    """Their DM reads about it the next time they come."""
    c = _any_campaign(db, campaign_id)
    if any(v["is_dm"] for v in hub.presence(c.id)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Its DM has it open right now")
    owner = db.get(User, c.owner_id)
    if owner and owner.id != me.id:
        owner.notices = [*(owner.notices or []), {"at": datetime.now(timezone.utc).isoformat(), "removed": c.name}][-50:]
    db.delete(c)
    db.commit()
    storage.delete_campaign_media(campaign_id)
    await hub.kick(campaign_id, lambda _: True)


@router.get("/auth/space")
def my_space(db: Session = Depends(get_db), me: User = Depends(get_current_user)) -> dict:
    ids = db.scalars(select(Campaign.id).where(Campaign.owner_id == me.id)).all()
    each = {str(c): space.campaign_bytes(c) for c in ids}
    shelf = space.shelf_bytes().get(str(me.id), 0)
    return {"limit_mb": space.limit_mb(db, me), "bytes": sum(each.values()) + shelf, "shelf_bytes": shelf,
            "campaigns": each, "notices": me.notices or []}


@router.delete("/auth/notices", status_code=status.HTTP_204_NO_CONTENT)
def read_notices(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    me.notices = []
    db.commit()
