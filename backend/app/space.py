"""Disk space: who takes it, how much they may take, and giving it back.

One DM can't fill the computer everybody plays on, and a full disk stops the database,
so every new picture and every import passes through `need_room` first.
Sizes are read from the disk each time: the folders are small and it can't drift.
"""
from __future__ import annotations

import json
import os
import shutil
import time
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .config import settings
from .house import get_house
from .models import Campaign, Card, Creature, GalleryImage, Map, User

MB = 1024 * 1024
KEEP_FREE = 1024 * MB      # never fill the disk further than this: the database needs it
LOW = 5 * 1024 * MB        # from here the house is told
GRACE = 24 * 3600          # a picture nobody uses waits this long (deleting a card can be undone)
SEEN_EVERY = timedelta(minutes=10)
ROOTS = ("public", "protected")


def _size(folder: str) -> int:
    try:
        return sum(e.stat().st_size for e in os.scandir(folder) if e.is_file())
    except FileNotFoundError:
        return 0


def campaign_bytes(campaign_id: uuid.UUID) -> int:
    return sum(_size(os.path.join(settings.media_dir, r, str(campaign_id))) for r in ROOTS)


def shelf_bytes() -> dict[str, int]:
    """What each DM's adventures on the shelf take, by the DM's id."""
    out: dict[str, int] = {}
    folder = os.path.join(settings.media_dir, "library")
    for fn in os.listdir(folder) if os.path.isdir(folder) else []:
        if fn.endswith(".json"):
            try:
                with open(os.path.join(folder, fn), encoding="utf-8") as fh:
                    by = str(json.load(fh).get("by", ""))
                out[by] = out.get(by, 0) + os.path.getsize(os.path.join(folder, fn[:-5] + ".zip"))
            except (OSError, ValueError, AttributeError):
                continue
    return out


def disk() -> tuple[int, int]:
    d = shutil.disk_usage(settings.media_dir if os.path.isdir(settings.media_dir) else ".")
    return d.total, d.free


def limit_mb(db: Session, user: User) -> int:
    """0 means no limit. The person who runs the house has none."""
    if user.is_admin:
        return 0
    return get_house(db)["space_mb"] if user.space_mb is None else user.space_mb


def used_by(db: Session, user: User) -> int:
    ids = db.scalars(select(Campaign.id).where(Campaign.owner_id == user.id)).all()
    return sum(campaign_bytes(c) for c in ids) + shelf_bytes().get(str(user.id), 0)


def need_room(db: Session, user: User | None, incoming: int, player: bool = False) -> None:
    if disk()[1] - incoming < KEEP_FREE:
        raise HTTPException(status.HTTP_507_INSUFFICIENT_STORAGE,
                            "The computer that runs this GameTable is almost full. Tell the person who runs it")
    if user is None:
        return
    limit = limit_mb(db, user) * MB
    if not limit or used_by(db, user) + incoming <= limit:
        return
    for cid in db.scalars(select(Campaign.id).where(Campaign.owner_id == user.id)).all():
        sweep(db, cid)
    if used_by(db, user) + incoming <= limit:
        return
    if player:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "This table has no room for more pictures. Tell your DM")
    raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        "That doesn't fit in your space here. Delete what you don't use, or ask the house for more")


def owner_of(db: Session, campaign_id: uuid.UUID) -> User | None:
    return db.scalar(select(User).join(Campaign, Campaign.owner_id == User.id).where(Campaign.id == campaign_id))


# --- pictures nobody uses any more -------------------------------------------------

def _in_use(db: Session, campaign_id: uuid.UUID) -> set[str]:
    cols = (Map.image_path, GalleryImage.image_path, Card.image_path,
            Creature.token_image_path, Creature.display_image_path, Creature.hidden_image_path)
    return {os.path.basename(p) for c in cols
            for p in db.scalars(select(c).where(c.class_.campaign_id == campaign_id, c.is_not(None))) if p}


def forget(db: Session, campaign_id: uuid.UUID, url: str | None, now: bool = True) -> None:
    """Call it after the row that used this picture is gone. Copies of a card share theirs,
    so it stays while anything uses it. now=False keeps it a day, for what can be undone."""
    from .storage import fs_path_for_url
    path = fs_path_for_url(url)
    if not path or os.path.basename(path) in _in_use(db, campaign_id):
        return
    try:
        os.remove(path) if now else os.utime(path)
    except OSError:
        pass


def _unused(folder: str, used: set[str]) -> list[str]:
    old = time.time() - GRACE
    try:
        return [e.path for e in os.scandir(folder) if e.is_file() and e.name not in used and e.stat().st_mtime < old]
    except FileNotFoundError:
        return []


def _leftovers(db: Session, campaign_id: uuid.UUID) -> list[str]:
    used = _in_use(db, campaign_id)
    return [p for r in ROOTS for p in _unused(os.path.join(settings.media_dir, r, str(campaign_id)), used)]


def sweep(db: Session, campaign_id: uuid.UUID) -> None:
    for p in _leftovers(db, campaign_id):
        try:
            os.remove(p)
        except OSError:
            pass


def all_leftovers(db: Session) -> list[str]:
    """Older versions kept every deleted picture, and what a broken import left behind."""
    known = {str(c) for c in db.scalars(select(Campaign.id))}
    out = [p for c in known for p in _leftovers(db, uuid.UUID(c))]
    for r in ROOTS:
        root = os.path.join(settings.media_dir, r)
        for name in os.listdir(root) if os.path.isdir(root) else []:
            try:
                uuid.UUID(name)  # only folders this app made
            except ValueError:
                continue
            if name not in known:
                out += _unused(os.path.join(root, name), set())
    return out


# --- who still comes ---------------------------------------------------------------

def seen(db: Session, user: User) -> None:
    now = datetime.now(timezone.utc)
    if user.last_seen is None or now - user.last_seen > SEEN_EVERY:
        db.execute(update(User).where(User.id == user.id).values(last_seen=now))
        db.commit()


def used_now(db: Session, campaign_id: uuid.UUID, opened: bool, played: bool) -> None:
    now = datetime.now(timezone.utc)
    values = {**({"last_opened": now} if opened else {}), **({"last_played": now} if played else {})}
    if values:
        db.execute(update(Campaign).where(Campaign.id == campaign_id).values(**values))
        db.commit()
