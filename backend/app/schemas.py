"""Pydantic DTOs.

The role-aware split is the heart of the security model: `*DM` schemas expose
everything, `*Public` schemas expose ONLY what a player may see. Player-facing
endpoints and the player WebSocket must serialize with the `*Public` variants so
hidden columns are never sent over the wire.
"""
from __future__ import annotations

import uuid
from datetime import datetime

from typing import Annotated

from pydantic import AwareDatetime, BaseModel, ConfigDict, EmailStr, Field, StringConstraints, model_validator


Condition = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]


# A place on a map, in its pixels. NaN or infinity would break every client.
Coord = Annotated[float, Field(ge=-1e6, le=1e6, allow_inf_nan=False)]


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Auth -------------------------------------------------------------------

class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    display_name: str = Field(min_length=1, max_length=120)
    code: str = Field(default="", max_length=40)  # the house code, where one is asked for
    about: str = Field(default="", max_length=300)  # "I run Fridays": for the house that approves


class UserOut(ORMModel):
    id: uuid.UUID
    email: EmailStr
    display_name: str
    is_admin: bool


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- Campaign ---------------------------------------------------------------

class TableInfo(BaseModel):
    """What people who walk in read about a table."""
    blurb: str = Field(default="", max_length=400)
    when: str = Field(default="", max_length=60)   # "19:30", "Now"
    level: str = Field(default="", max_length=60)  # "Beginners welcome"


class CampaignCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""


class CampaignUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    description: str | None = None
    active_map_id: uuid.UUID | None = None
    active_image_id: uuid.UUID | None = None
    table_open: bool | None = None
    table_info: TableInfo | None = None


class CampaignOut(ORMModel):
    id: uuid.UUID
    name: str
    description: str
    active_map_id: uuid.UUID | None
    active_image_id: uuid.UUID | None
    archived_at: datetime | None
    table_open: bool = False
    table_info: TableInfo = TableInfo()
    created_at: datetime


# --- Creature: DM view vs player (public) view ------------------------------

class CreatureDM(ORMModel):
    id: uuid.UUID
    name: str
    type: str
    token_image_path: str | None
    display_image_path: str | None
    public_stats: str
    hidden_stats: str          # DM-only
    hidden_image_path: str | None  # DM-only
    visibility: str


class CreaturePublic(ORMModel):
    """What a player receives when they click a visible token. No hidden_* fields."""
    id: uuid.UUID
    name: str
    type: str
    token_image_path: str | None
    display_image_path: str | None
    public_stats: str

    @classmethod
    def from_creature(cls, creature) -> "CreaturePublic":
        return cls.model_validate(creature)


# --- Token: DM view vs player view ------------------------------------------

class TokenDM(ORMModel):
    id: uuid.UUID
    map_id: uuid.UUID
    creature_id: uuid.UUID | None
    owner_seat_id: uuid.UUID | None
    label: str
    x: float
    y: float
    size: float
    rotation: float
    color: str
    border_color: str | None
    hidden_from_players: bool
    locked: bool
    z_index: int
    hp: int | None = None
    hp_max: int | None = None
    conditions: list[str] = []


class TokenPublic(ORMModel):
    """Players never receive hidden tokens at all; this is for visible ones."""
    id: uuid.UUID
    creature_id: uuid.UUID | None
    owner_seat_id: uuid.UUID | None
    label: str
    x: float
    y: float
    size: float
    rotation: float
    color: str
    border_color: str | None
    z_index: int
    hp: int | None = None
    hp_max: int | None = None
    conditions: list[str] = []

    @model_validator(mode="after")
    def _monster_hp_stays_with_the_dm(self):
        # Party members see each other's health; a monster's is the DM's secret.
        if self.owner_seat_id is None:
            self.hp = None
            self.hp_max = None
        return self


# --- Map: DM view vs player view --------------------------------------------

class MapDM(ORMModel):
    id: uuid.UUID
    campaign_id: uuid.UUID
    name: str
    image_path: str
    width: int
    height: int
    grid_type: str
    grid_size: float
    grid_offset_x: float
    grid_offset_y: float
    grid_color: str
    unit_per_cell: float
    fog: dict            # full fog shapes — DM only
    sort_order: int


class MapPublic(ORMModel):
    """Players get the map + the revealed fog regions (what to show)."""
    id: uuid.UUID
    name: str
    image_path: str
    width: int
    height: int
    grid_type: str
    grid_size: float
    grid_offset_x: float
    grid_offset_y: float
    grid_color: str
    unit_per_cell: float
    fog: dict  # NOTE: the player serializer passes only the "revealed" set, not hidden hints


# --- Map updates & fog ------------------------------------------------------

class MapUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    grid_type: str | None = Field(default=None, pattern="^(square|none)$")
    grid_size: float | None = Field(default=None, ge=4, le=4000, allow_inf_nan=False)
    grid_offset_x: float | None = Field(default=None, ge=-4000, le=4000, allow_inf_nan=False)
    grid_offset_y: float | None = Field(default=None, ge=-4000, le=4000, allow_inf_nan=False)
    grid_color: str | None = Field(default=None, pattern="^#[0-9a-fA-F]{6}$")
    unit_per_cell: float | None = Field(default=None, gt=0, le=100000, allow_inf_nan=False)
    sort_order: int | None = None


class FogUpdate(BaseModel):
    op: str  # "reveal" | "hide" | "reset" | "set" (shape={"revealed": [...]})
    shape: dict | None = None  # polygon/rect in map coords; None for reset


# --- Token create / update --------------------------------------------------

class TokenCreate(BaseModel):
    creature_id: uuid.UUID | None = None
    owner_seat_id: uuid.UUID | None = None
    label: str = ""
    x: Coord = 0.0
    y: Coord = 0.0
    size: float = Field(default=1, ge=0.25, le=20, allow_inf_nan=False)
    rotation: float = 0.0
    color: str = "#888888"
    border_color: str | None = None
    hidden_from_players: bool = False
    locked: bool = False
    z_index: int = 0
    hp: int | None = Field(default=None, ge=-9999, le=99999)
    hp_max: int | None = Field(default=None, ge=0, le=99999)
    conditions: list[Condition] = Field(default_factory=list, max_length=16)


class TokenUpdate(BaseModel):
    label: str | None = None
    x: Coord | None = None
    y: Coord | None = None
    size: float | None = Field(default=None, ge=0.25, le=20, allow_inf_nan=False)
    rotation: float | None = None
    color: str | None = None
    border_color: str | None = None
    hidden_from_players: bool | None = None
    locked: bool | None = None
    z_index: int | None = None
    owner_seat_id: uuid.UUID | None = None
    hp: int | None = Field(default=None, ge=-9999, le=99999)
    hp_max: int | None = Field(default=None, ge=0, le=99999)
    conditions: list[Condition] | None = Field(default=None, max_length=16)


class TokenStatus(BaseModel):
    """What a player may change on their own token: health and conditions."""
    hp: int | None = Field(default=None, ge=-9999, le=99999)
    hp_max: int | None = Field(default=None, ge=0, le=99999)
    conditions: list[Condition] | None = Field(default=None, max_length=16)


# --- Combat -------------------------------------------------------------------

class CombatEntry(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    token_id: uuid.UUID | None = None
    name: str = Field(default="", max_length=120)
    init: float | None = Field(default=None, ge=-99, le=999)
    bonus: int = Field(default=0, ge=-50, le=50)
    hidden: bool = False  # e.g. "Lair action": in the DM's order, never shown to players


class CombatState(BaseModel):
    round: int = Field(default=1, ge=1, le=9999)
    turn: int = Field(default=0, ge=0)
    entries: list[CombatEntry] = Field(default_factory=list, max_length=80)


class InitiativeRoll(BaseModel):
    bonus: int = Field(default=0, ge=-50, le=50)


# --- Creature create / update -----------------------------------------------

class CreatureCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    type: str = "creature"
    public_stats: str = ""
    hidden_stats: str = ""
    visibility: str = "hidden"


class CreatureUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    type: str | None = None
    public_stats: str | None = None
    hidden_stats: str | None = None
    visibility: str | None = None


# --- Notes ------------------------------------------------------------------

class NoteCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = ""
    visibility: str = "hidden"
    sort_order: int = 0


class NoteUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    body: str | None = None
    visibility: str | None = None
    sort_order: int | None = None


class NoteDM(ORMModel):
    id: uuid.UUID
    title: str
    body: str
    visibility: str
    sort_order: int


class NotePublic(ORMModel):
    id: uuid.UUID
    title: str
    body: str


# --- Cards ------------------------------------------------------------------

CARD_KINDS = ("item", "quest", "spell", "clue", "other")


class CardField(BaseModel):
    label: str = Field(default="", max_length=60)
    value: str = Field(default="", max_length=300)
    secret: bool = False


class CardCreate(BaseModel):
    kind: str = Field(default="item", pattern="^(item|quest|spell|clue|other)$")
    title: str = Field(min_length=1, max_length=200)
    tagline: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=20000)
    fields: list[CardField] = Field(default_factory=list, max_length=40)
    dm_notes: str = Field(default="", max_length=20000)
    location: str = Field(default="dm", pattern="^(dm|party|seat)$")
    holder_seat_id: uuid.UUID | None = None
    image_path: str | None = Field(default=None, max_length=500)  # art already in this campaign (undo a delete)


class CardUpdate(BaseModel):
    kind: str | None = Field(default=None, pattern="^(item|quest|spell|clue|other)$")
    title: str | None = Field(default=None, min_length=1, max_length=200)
    tagline: str | None = Field(default=None, max_length=200)
    body: str | None = Field(default=None, max_length=20000)
    fields: list[CardField] | None = Field(default=None, max_length=40)
    dm_notes: str | None = Field(default=None, max_length=20000)


class CardMove(BaseModel):
    """Where a card goes: the DM's deck, the party table, or a character's pack."""
    location: str = Field(pattern="^(dm|party|seat)$")
    holder_seat_id: uuid.UUID | None = None


class CardDM(ORMModel):
    id: uuid.UUID
    kind: str
    title: str
    tagline: str
    body: str
    fields: list[CardField]
    dm_notes: str
    image_path: str | None
    location: str
    holder_seat_id: uuid.UUID | None
    created_by_seat_id: uuid.UUID | None
    sort_order: int
    updated_at: datetime


class CardPublic(BaseModel):
    """What a player receives: secret rows and the DM's notes are left out."""
    id: uuid.UUID
    kind: str
    title: str
    tagline: str
    body: str
    fields: list[CardField]
    image_path: str | None
    location: str
    holder_seat_id: uuid.UUID | None
    created_by_seat_id: uuid.UUID | None
    updated_at: datetime

    @classmethod
    def from_card(cls, c) -> "CardPublic":
        return cls(
            id=c.id, kind=c.kind, title=c.title, tagline=c.tagline, body=c.body,
            fields=[CardField(**f) for f in (c.fields or []) if not f.get("secret")],
            image_path=c.image_path, location=c.location, holder_seat_id=c.holder_seat_id,
            created_by_seat_id=c.created_by_seat_id, updated_at=c.updated_at,
        )


class PlayerCardCreate(BaseModel):
    kind: str = Field(default="spell", pattern="^(item|quest|spell|clue|other)$")
    title: str = Field(min_length=1, max_length=200)
    tagline: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=20000)
    fields: list[CardField] = Field(default_factory=list, max_length=40)


class PlayerCardUpdate(BaseModel):
    kind: str | None = Field(default=None, pattern="^(item|quest|spell|clue|other)$")
    title: str | None = Field(default=None, min_length=1, max_length=200)
    tagline: str | None = Field(default=None, max_length=200)
    body: str | None = Field(default=None, max_length=20000)
    fields: list[CardField] | None = Field(default=None, max_length=40)


class PlayerCardMove(BaseModel):
    """A player's move: take from the party, give to a character, or put on the table."""
    to: str = Field(pattern="^(me|party|seat|dm)$")
    seat_id: uuid.UUID | None = None


# --- Gallery ----------------------------------------------------------------

class GalleryImageOut(ORMModel):
    id: uuid.UUID
    name: str
    image_path: str
    is_shared: bool
    created_at: datetime


# --- Player composite view --------------------------------------------------

class PlayerState(BaseModel):
    campaign_name: str
    active_map: MapPublic | None
    tokens: list[TokenPublic]
    active_image: GalleryImageOut | None
    seat_id: uuid.UUID | None


# --- Server-shared bestiary (cross-DM creature library) ---------------------

class BestiaryEntry(BaseModel):
    """A creature another DM has shared to the server. PUBLIC content only."""
    id: uuid.UUID
    name: str
    type: str
    public_stats: str
    token_image_path: str | None = None
    display_image_path: str | None = None
    contributor: str          # the sharing DM's display name
    mine: bool                # whether the requester owns the source campaign


class BestiaryCopyRequest(BaseModel):
    campaign_id: uuid.UUID    # one of the requester's own campaigns to copy into


# --- Seats (players claim a character over the shared link) ------------------

class SeatPublic(BaseModel):
    """What a joining player sees in the character picker. No claim_token."""
    id: uuid.UUID
    name: str
    color: str
    claimed: bool
    claimed_by: str | None = None
    token_image_path: str | None = None  # thumbnail of the character's token, if any


class SeatDM(ORMModel):
    id: uuid.UUID
    name: str
    color: str
    claimed: bool
    claimed_by: str | None
    sort_order: int


class SeatCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    color: str = "#3366cc"


class SeatClaimRequest(BaseModel):
    player_name: str = Field(default="Player", max_length=120)


class SeatClaimResponse(BaseModel):
    seat_id: uuid.UUID
    claim_token: str
    name: str
    color: str


class SeatReleaseRequest(BaseModel):
    claim_token: str = Field(min_length=1, max_length=64)


# --- Dice -------------------------------------------------------------------

class RollRequest(BaseModel):
    formula: str = Field(min_length=1, max_length=120)  # e.g. "2d20+5", "1d8-1"
    visibility: str = "public"  # public | private
    label: str | None = Field(default=None, max_length=60)  # e.g. "Sword attack"


class PlayerRollRequest(RollRequest):
    player_name: str = Field(default="Player", max_length=120)


class DiceRollOut(ORMModel):
    id: uuid.UUID
    roller_type: str
    roller_name: str
    formula: str
    detail: dict
    total: int
    visibility: str
    created_at: datetime


# --- Share links ------------------------------------------------------------

class ShareLinkCreate(BaseModel):
    label: str = ""
    kind: str = "shared"  # shared | seat
    seat_id: uuid.UUID | None = None
    expires_at: datetime | None = None


class ShareLinkOut(ORMModel):
    id: uuid.UUID
    token: str
    label: str
    kind: str
    seat_id: uuid.UUID | None
    revoked: bool
    expires_at: datetime | None
    created_at: datetime


# --- Screens (a TV as the table) ----------------------------------------------

class ScreenSettings(BaseModel):
    """The glass, and what goes on it besides the map."""
    diagonal_in: float | None = Field(default=None, ge=5, le=400, allow_inf_nan=False)
    fine: float = Field(default=1.0, ge=0.5, le=2, allow_inf_nan=False)  # correction after measuring with a ruler
    rotate: int = Field(default=0, multiple_of=90, ge=0, le=270)
    tokens: str = Field(default="all", pattern="^(all|no_party|none)$")  # real miniatures stand there
    grid: bool = True
    turns: bool = True
    dice: bool = True
    qr: bool = True


class ScreenView(BaseModel):
    # fit: everything explored · area: a box the DM drew · inch: true size, for miniatures
    mode: str = Field(default="fit", pattern="^(fit|area|inch)$")
    x: Coord | None = None  # the middle of what it shows (area, inch)
    y: Coord | None = None
    w: float | None = Field(default=None, gt=0, le=1e6, allow_inf_nan=False)
    h: float | None = Field(default=None, gt=0, le=1e6, allow_inf_nan=False)
    blank: bool = False
    calibrate: bool = False


class ScreenConnect(BaseModel):
    code: str = Field(default="", max_length=12)  # empty: this computer's own second screen
    name: str = Field(default="", max_length=80)


class ScreenUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=80)
    settings: ScreenSettings | None = None
    view: ScreenView | None = None


class ScreenOut(BaseModel):
    id: uuid.UUID
    name: str
    settings: ScreenSettings
    view: ScreenView
    online: bool
    rect: dict | None = None  # the part of the map it shows now


# --- The house ------------------------------------------------------------------

class HouseUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=80)
    registration: str | None = Field(default=None, pattern="^(open|code|closed|ask)$")
    board: bool | None = None
    tavern: bool | None = None
    space_mb: int | None = Field(default=None, ge=0, le=10_000_000)
    places: list[Annotated[str, Field(min_length=1, max_length=60)]] | None = Field(default=None, max_length=60)


class HouseUserUpdate(BaseModel):
    status: str | None = Field(default=None, pattern="^(active|paused)$")
    trusted: bool | None = None
    space_mb: int | None = Field(default=None, ge=0, le=10_000_000)  # null: like everybody


class TableAsk(BaseModel):
    kind: str = Field(pattern="^(party|open)$")
    starts_at: AwareDatetime
    hours: float = Field(default=4, gt=0, le=24)
    people: int = Field(default=4, ge=1, le=60)
    note: str = Field(default="", max_length=400)


class TableReserve(TableAsk):
    """The house books it for a DM."""
    user_id: uuid.UUID
    place: str = Field(default="", max_length=60)


class TableDecision(BaseModel):
    status: str | None = Field(default=None, pattern="^(approved|refused|closed)$")
    kind: str | None = Field(default=None, pattern="^(party|open)$")
    starts_at: AwareDatetime | None = None
    hours: float | None = Field(default=None, gt=0, le=24)
    people: int | None = Field(default=None, ge=0, le=60)
    place: str | None = Field(default=None, max_length=60)
    reply: str | None = Field(default=None, max_length=400)


class PasswordChange(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(min_length=8, max_length=200)


class HouseUserCreate(BaseModel):
    email: EmailStr
    display_name: str = Field(min_length=1, max_length=120)


class LibraryPublish(BaseModel):
    campaign_id: uuid.UUID
