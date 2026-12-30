"""GameTable API entrypoint."""
from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import settings
from .routers.network import LAN_ORIGIN_RE
from .routers import (
    network,
    auth,
    bestiary,
    bundle,
    cards,
    combat,
    campaigns,
    creatures,
    gallery,
    house,
    library,
    maps,
    notes,
    player,
    screens,
    seats,
    tokens,
    uploads,
    ws,
    space,
)

PUBLIC_MEDIA_DIR = os.path.join(settings.media_dir, "public")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Schema is managed by Alembic: run `alembic upgrade head` before starting
    # (docker-compose does this automatically). We only ensure media dirs here.
    os.makedirs(PUBLIC_MEDIA_DIR, exist_ok=True)
    os.makedirs(os.path.join(settings.media_dir, "protected"), exist_ok=True)
    yield


app = FastAPI(title="GameTable API", version="0.6.0", lifespan=lifespan)

@app.exception_handler(RequestValidationError)
async def invalid(_, exc: RequestValidationError):
    # Without echoing what was sent: it can hold a password, or a NaN that JSON can't carry.
    return JSONResponse({"detail": [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]},
                        status_code=422)


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=LAN_ORIGIN_RE if settings.cors_allow_lan else None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(network.router)
app.include_router(campaigns.router)
app.include_router(bundle.router)
app.include_router(maps.router)
app.include_router(tokens.router)
app.include_router(creatures.router)
app.include_router(bestiary.router)
app.include_router(notes.router)
app.include_router(cards.router)
app.include_router(combat.router)
app.include_router(gallery.router)
app.include_router(seats.router)
app.include_router(player.router)
app.include_router(uploads.router)
app.include_router(screens.router)
app.include_router(house.router)
app.include_router(space.router)
app.include_router(library.router)
app.include_router(ws.router)

# Public assets only. DM-only images are served through uploads.py with an
# ownership check — never from this static mount (see REQUIREMENTS §6).
os.makedirs(PUBLIC_MEDIA_DIR, exist_ok=True)
app.mount("/media", StaticFiles(directory=PUBLIC_MEDIA_DIR), name="media")


@app.get("/health", tags=["meta"])
def health():
    return {"status": "ok", "service": "gametable-api", "version": app.version}


# Possible future work: richer fog geometry (server-side tiling for true fog
# security), and a Redis-backed hub for multi-worker deployments. See REQUIREMENTS §7.
