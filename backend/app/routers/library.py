"""Adventures anybody on this GameTable can start with one click.

Two shelves: the ones that come with GameTable (`library_dir`, read only) and the
ones DMs here shared with each other (`<media>/library/`). Starting one always
makes a new campaign, so tonight's group begins from the first page.
"""
from __future__ import annotations

import json
import os
import re
import uuid
import zipfile

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from .. import bundle as bundle_svc
from .. import space
from ..config import settings
from ..database import get_db
from ..deps import get_current_user, get_owned_campaign
from ..models import Campaign, User
from ..schemas import CampaignOut, LibraryPublish

router = APIRouter(prefix="/library", tags=["library"])


def _shared_dir() -> str:
    return os.path.join(settings.media_dir, "library")


def _describe(path: str) -> dict | None:
    try:
        with zipfile.ZipFile(path) as zf:
            m = json.loads(zf.read(min((n for n in zf.namelist() if n.endswith("bundle.json")), key=len)))
        c = m.get("campaign") or {}
        return {"name": str(c.get("name", "")), "description": str(c.get("description", "")),
                "lang": str(c.get("lang", "")), "heroes": len(m.get("seats") or []), "maps": len(m.get("maps") or [])}
    except (OSError, ValueError, KeyError, zipfile.BadZipFile, AttributeError):
        return None


def _shelf(directory: str, built_in: bool, user: User) -> list[dict]:
    out = []
    for fn in sorted(os.listdir(directory)) if os.path.isdir(directory) else []:
        if not fn.endswith(".zip"):
            continue
        d = _describe(os.path.join(directory, fn))
        if not d:
            continue
        by: dict = {}
        if not built_in:
            try:
                with open(os.path.join(directory, fn[:-4] + ".json"), encoding="utf-8") as fh:
                    by = json.load(fh)
            except (OSError, ValueError):
                pass
        out.append({"id": fn[:-4], "built_in": built_in, "by": by.get("by_name", ""),
                    "mine": not built_in and (by.get("by") == str(user.id) or user.is_admin), **d})
    return out


def _find(item: str) -> tuple[str, bool]:
    if re.fullmatch(r"[a-zA-Z0-9-]{1,80}", item):
        for directory, built_in in ((settings.library_dir, True), (_shared_dir(), False)):
            path = os.path.join(directory, item + ".zip")
            if os.path.isfile(path):
                return path, built_in
    raise HTTPException(status.HTTP_404_NOT_FOUND, "That adventure isn't here any more")


@router.get("")
def list_library(user: User = Depends(get_current_user)) -> list[dict]:
    return _shelf(settings.library_dir, True, user) + _shelf(_shared_dir(), False, user)


@router.post("/{item}/start", response_model=CampaignOut, status_code=status.HTTP_201_CREATED)
def start(item: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    path, _ = _find(item)
    with open(path, "rb") as fh:
        data = fh.read()
    try:
        return bundle_svc.import_bundle(db, user, data)
    except bundle_svc.BundleError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e))


@router.post("", status_code=status.HTTP_201_CREATED)
def publish(payload: LibraryPublish, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    """A copy of one of your campaigns for the other DMs here, secrets and notes included."""
    campaign: Campaign = get_owned_campaign(payload.campaign_id, db, user)
    data = bundle_svc.export_campaign(db, campaign)
    space.need_room(db, user, len(data))
    os.makedirs(_shared_dir(), exist_ok=True)
    item = uuid.uuid4().hex
    base = os.path.join(_shared_dir(), item)
    with open(base + ".json", "w", encoding="utf-8") as fh:
        json.dump({"by": str(user.id), "by_name": user.display_name}, fh)
    with open(base + ".part", "wb") as fh:
        fh.write(data)
    os.replace(base + ".part", base + ".zip")
    return {"id": item}


@router.delete("/{item}", status_code=status.HTTP_204_NO_CONTENT)
def remove(item: str, user: User = Depends(get_current_user)):
    path, built_in = _find(item)
    if built_in or not any(x["id"] == item and x["mine"] for x in _shelf(_shared_dir(), False, user)):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the DM who shared it can take it off the shelf")
    os.remove(path)
    if os.path.exists(path[:-4] + ".json"):
        os.remove(path[:-4] + ".json")
