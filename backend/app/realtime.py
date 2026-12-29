"""In-process WebSocket hub, grouped by campaign.

The hub is the permission gate for live sync: the DM connection receives every
event; player connections receive only events marked player-visible. For a
multi-worker deployment, back this with Redis pub/sub later (see REQUIREMENTS §7).
"""
from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass, field

from fastapi import WebSocket


@dataclass
class Connection:
    ws: WebSocket
    is_dm: bool
    seat_id: uuid.UUID | None = None
    name: str = "Player"
    color: str = "#8aa0ff"
    last_ping: float = 0.0
    link_id: uuid.UUID | None = None    # the share link they came in with
    screen_id: uuid.UUID | None = None  # a TV: sees what players see, says nothing
    rect: dict | None = None            # the part of the map that TV shows


@dataclass
class Room:
    connections: list[Connection] = field(default_factory=list)


class Hub:
    def __init__(self) -> None:
        self._rooms: dict[uuid.UUID, Room] = {}
        self._lock = asyncio.Lock()

    async def connect(self, campaign_id: uuid.UUID, conn: Connection) -> None:
        await conn.ws.accept()
        async with self._lock:
            self._rooms.setdefault(campaign_id, Room()).connections.append(conn)

    async def disconnect(self, campaign_id: uuid.UUID, conn: Connection) -> None:
        async with self._lock:
            room = self._rooms.get(campaign_id)
            if room and conn in room.connections:
                room.connections.remove(conn)
            if room and not room.connections:
                self._rooms.pop(campaign_id, None)

    async def broadcast(
        self,
        campaign_id: uuid.UUID,
        message: dict | None,
        *,
        dm_only: bool = False,
        player_payload: dict | None = None,
    ) -> None:
        """Fan out an event.

        - `message`: sent to DM connections (None → send nothing to DMs).
        - `dm_only=True`: players receive nothing (e.g. a private roll, a
          hidden-token move the players must not see).
        - `player_payload`: players receive this filtered payload instead of
          `message` (e.g. a token's public fields only). Falls back to `message`.
        """
        room = self._rooms.get(campaign_id)
        if not room:
            return
        player_msg = player_payload if player_payload is not None else message
        dead: list[Connection] = []
        for conn in list(room.connections):
            try:
                if conn.is_dm:
                    if message is not None:
                        await conn.ws.send_json(message)
                elif not dm_only and player_msg is not None:
                    await conn.ws.send_json(player_msg)
            except Exception:
                dead.append(conn)
        for conn in dead:
            await self.disconnect(campaign_id, conn)

    async def broadcast_each(self, campaign_id: uuid.UUID, build) -> None:
        """Send each connection its own message: `build(conn)` returns a dict, or
        None to send that connection nothing. For data that differs per player
        (cards in someone's pack)."""
        room = self._rooms.get(campaign_id)
        if not room:
            return
        dead: list[Connection] = []
        for conn in list(room.connections):
            try:
                msg = build(conn)
                if msg is not None:
                    await conn.ws.send_json(msg)
            except Exception:
                dead.append(conn)
        for conn in dead:
            await self.disconnect(campaign_id, conn)

    async def kick(self, campaign_id: uuid.UUID, who, message: dict | None = None) -> None:
        """Close the connections `who(conn)` picks, after an optional last message."""
        room = self._rooms.get(campaign_id)
        for conn in [c for c in (room.connections if room else []) if not c.is_dm and who(c)]:
            try:
                if message:
                    await conn.ws.send_json(message)
                await conn.ws.close(code=4404)
            except Exception:
                pass
            await self.disconnect(campaign_id, conn)

    def screens(self, campaign_id: uuid.UUID) -> dict[uuid.UUID, "Connection"]:
        room = self._rooms.get(campaign_id)
        return {c.screen_id: c for c in (room.connections if room else []) if c.screen_id}

    def presence(self, campaign_id: uuid.UUID) -> list[dict]:
        room = self._rooms.get(campaign_id)
        if not room:
            return []
        return [
            {"is_dm": c.is_dm, "name": c.name, "color": c.color, "seat_id": str(c.seat_id) if c.seat_id else None}
            for c in room.connections if not c.screen_id
        ]

    async def broadcast_presence(self, campaign_id: uuid.UUID) -> None:
        await self.broadcast(campaign_id, {"type": "presence", "viewers": self.presence(campaign_id)})


hub = Hub()
