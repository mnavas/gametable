"""Media storage: public assets vs DM-only (protected) assets.

Public assets (maps, token/display images, gallery) live under
`<media>/public/<campaign_id>/` and are served by the static mount at `/media`.
Protected assets (a creature's hidden image) live under
`<media>/protected/<campaign_id>/` and are served ONLY through an authorized
endpoint (see routers/uploads.py). DB columns store the servable URL path.
"""
from __future__ import annotations

import os
import shutil
import threading
import uuid

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from . import space
from .config import settings

_ALLOWED = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
}
# Extensions we accept when saving raw bytes (e.g. from an imported bundle).
_ALLOWED_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
_MAX_BYTES = 25 * 1024 * 1024  # 25 MB

_saving = threading.Lock()  # one at a time, so many at once can't slip past the limit together

PUBLIC_URL_PREFIX = "/media"
PROTECTED_URL_PREFIX = "/media-protected"


def _public_root() -> str:
    return os.path.join(settings.media_dir, "public")


def _protected_root() -> str:
    return os.path.join(settings.media_dir, "protected")


def protected_fs_path(campaign_id: uuid.UUID, filename: str) -> str:
    return os.path.join(_protected_root(), str(campaign_id), filename)


def _save(db: Session, file: UploadFile, root: str, campaign_id: uuid.UUID, player: bool = False) -> str:
    ext = _ALLOWED.get(file.content_type or "")
    if not ext:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Only PNG/JPEG/WebP/GIF images allowed")
    data = file.file.read()
    if len(data) > _MAX_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Image too large (max 25 MB)")
    dest_dir = os.path.join(root, str(campaign_id))
    name = f"{uuid.uuid4().hex}{ext}"
    with _saving:
        space.need_room(db, space.owner_of(db, campaign_id), len(data), player)
        os.makedirs(dest_dir, exist_ok=True)
        with open(os.path.join(dest_dir, name), "wb") as fh:
            fh.write(data)
    return name


def save_public(db: Session, file: UploadFile, campaign_id: uuid.UUID, player: bool = False) -> str:
    """Save and return the servable URL path, e.g. '/media/<cid>/<file>'."""
    name = _save(db, file, _public_root(), campaign_id, player)
    return f"/media/{campaign_id}/{name}"


def save_protected(db: Session, file: UploadFile, campaign_id: uuid.UUID) -> str:
    """Save a DM-only image; returns '/media-protected/<cid>/<file>'."""
    name = _save(db, file, _protected_root(), campaign_id)
    return f"/media-protected/{campaign_id}/{name}"


def delete_campaign_media(campaign_id: uuid.UUID) -> None:
    """A deleted campaign takes its pictures with it."""
    for root in (_public_root(), _protected_root()):
        shutil.rmtree(os.path.join(root, str(campaign_id)), ignore_errors=True)


# --- Raw-bytes helpers (used by bundle import) ------------------------------

def _save_bytes(data: bytes, ext: str, dest_dir: str) -> str:
    ext = ext.lower()
    if ext == ".jpeg":
        ext = ".jpg"
    if ext not in _ALLOWED_EXT:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"Unsupported image type: {ext}")
    if len(data) > _MAX_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Image too large (max 25 MB)")
    os.makedirs(dest_dir, exist_ok=True)
    name = f"{uuid.uuid4().hex}{ext}"
    with open(os.path.join(dest_dir, name), "wb") as fh:
        fh.write(data)
    return name


def save_public_bytes(data: bytes, ext: str, campaign_id: uuid.UUID) -> str:
    name = _save_bytes(data, ext, os.path.join(_public_root(), str(campaign_id)))
    return f"/media/{campaign_id}/{name}"


def save_protected_bytes(data: bytes, ext: str, campaign_id: uuid.UUID) -> str:
    name = _save_bytes(data, ext, os.path.join(_protected_root(), str(campaign_id)))
    return f"/media-protected/{campaign_id}/{name}"


def fs_path_for_url(url: str | None) -> str | None:
    """Resolve a stored servable path ('/media/<cid>/<file>' or
    '/media-protected/<cid>/<file>') back to a filesystem path, for export.

    Returns None for empty, external (http) or unrecognized paths.
    """
    if not url or url.startswith("http"):
        return None
    for prefix, root in ((PROTECTED_URL_PREFIX, _protected_root()), (PUBLIC_URL_PREFIX, _public_root())):
        if url.startswith(prefix + "/"):
            rel = url[len(prefix) + 1:]
            # Guard against traversal; only '<cid>/<file>' is valid.
            parts = [p for p in rel.split("/") if p not in ("", ".", "..")]
            if len(parts) != 2:
                return None
            return os.path.join(root, *parts)
    return None
