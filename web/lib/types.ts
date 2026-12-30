// Mirrors the backend Pydantic schemas (app/schemas.py).

export interface User {
  id: string;
  email: string;
  display_name: string;
  is_admin: boolean;
}

export interface Campaign {
  id: string;
  name: string;
  description: string;
  active_map_id: string | null;
  active_image_id: string | null;
  archived_at: string | null;
  /** On the "Tables tonight" page, for people who walk in. */
  table_open: boolean;
  table_info: { blurb: string; when: string; level: string };
  created_at: string;
}

export interface FogState {
  revealed?: FogShape[];
  hidden?: FogShape[];
}

export interface FogShape {
  type: "rect";
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GameMap {
  id: string;
  campaign_id?: string;
  name: string;
  image_path: string;
  width: number;
  height: number;
  grid_type: string;
  grid_size: number;
  grid_offset_x: number;
  grid_offset_y: number;
  grid_color: string;
  unit_per_cell: number;
  fog: FogState;
  sort_order?: number;
}

export interface Token {
  id: string;
  map_id?: string;
  creature_id: string | null;
  owner_seat_id: string | null;
  label: string;
  x: number;
  y: number;
  size: number;
  rotation: number;
  color: string;
  border_color: string | null;
  hidden_from_players?: boolean;
  locked?: boolean;
  z_index: number;
  /** Players only get HP for the party's tokens; a monster's stays with the DM. */
  hp?: number | null;
  hp_max?: number | null;
  conditions?: string[];
}

export interface CombatEntry {
  id: string;
  token_id: string | null;
  name: string;
  init: number | null;
  bonus?: number;
  hidden?: boolean;
  owner_seat_id?: string | null;
  /** DM view: the token was removed from the map. */
  gone?: boolean;
}

/** DM view: everything. */
export interface CombatDM {
  round: number;
  turn: number;
  entries: CombatEntry[];
}

/** Player view: hidden entries left out; `hidden_turn` = someone the DM hides is acting. */
export interface CombatPublic {
  round: number;
  entries: CombatEntry[];
  current_id: string | null;
  hidden_turn: boolean;
}

export interface Creature {
  id: string;
  name: string;
  type: string;
  token_image_path: string | null;
  display_image_path: string | null;
  public_stats: string;
  hidden_stats?: string;
  hidden_image_path?: string | null;
  visibility?: string;
}

export interface CreaturePublic {
  id: string;
  name: string;
  type: string;
  token_image_path: string | null;
  display_image_path: string | null;
  public_stats: string;
}

export interface BestiaryEntry {
  id: string;
  name: string;
  type: string;
  public_stats: string;
  token_image_path: string | null;
  display_image_path: string | null;
  contributor: string;
  mine: boolean;
}

export interface Seat {
  id: string;
  name: string;
  color: string;
  claimed: boolean;
  claimed_by?: string | null;
  token_image_path?: string | null;
  sort_order?: number;
}

export interface SeatClaim {
  seat_id: string;
  claim_token: string;
  name: string;
  color: string;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  visibility?: string; // "hidden" | "public" (DM view only; omitted for players)
  sort_order?: number;
}

export type CardKind = "item" | "quest" | "spell" | "clue" | "other";
export type CardLocation = "dm" | "party" | "seat";

export interface CardField {
  label: string;
  value: string;
  secret: boolean; // DM-only row; never sent to players
}

export interface Card {
  id: string;
  kind: CardKind;
  title: string;
  tagline: string;
  body: string;
  fields: CardField[];
  dm_notes?: string; // DM view only
  image_path: string | null;
  location: CardLocation;
  holder_seat_id: string | null;
  created_by_seat_id: string | null;
  sort_order?: number;
  updated_at: string;
}

/** What just happened to a card, sent along with the card list. */
export interface CardEvent {
  action: "new" | "edit" | "move" | "delete";
  card_id: string | null;
  title: string;
  kind: CardKind;
  by_seat_id: string | null; // null: the DM
  from: { location: CardLocation; seat_id: string | null } | null;
  to: { location: CardLocation; seat_id: string | null } | null;
}

export interface DiceRoll {
  id: string;
  roller_type: string;
  roller_name: string;
  formula: string;
  detail: {
    rolls: number[];
    modifier: number;
    total: number;
    groups?: { count: number; sides: number; sign: number; rolls: number[] }[];
    label?: string;
    [k: string]: unknown;
  };
  total: number;
  visibility: string;
  created_at: string;
}

export interface ShareLink {
  id: string;
  token: string;
  label: string;
  kind: string;
  seat_id: string | null;
  revoked: boolean;
  expires_at: string | null;
  created_at: string;
}

export interface GalleryImage {
  id: string;
  name: string;
  image_path: string;
  is_shared: boolean;
  created_at: string;
}

export interface Viewer {
  is_dm: boolean;
  name: string;
  color: string;
  seat_id: string | null;
}

export interface PlayerState {
  campaign_name: string;
  active_map: GameMap | null;
  tokens: Token[];
  active_image: GalleryImage | null;
  seat_id: string | null;
}

/** The glass of a TV and what goes on it besides the map. */
export interface ScreenSettings {
  diagonal_in: number | null;
  fine: number;
  rotate: number;
  tokens: "all" | "no_party" | "none";
  grid: boolean;
  turns: boolean;
  dice: boolean;
  qr: boolean;
}

/** Where a TV looks. */
export interface ScreenView {
  mode: "fit" | "area" | "inch";
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  blank: boolean;
  calibrate: boolean;
}

export interface TvScreen {
  id: string;
  name: string;
  settings: ScreenSettings;
  view: ScreenView;
  online: boolean;
  rect: { x: number; y: number; w: number; h: number } | null;
}

export interface House {
  name: string;
  /** "first": nobody has an account yet. */
  registration: "first" | "open" | "code" | "closed" | "ask";
  board: boolean;
  tavern: boolean;
  lan_address: string | null;
}

export interface HouseSettings {
  name: string;
  registration: "open" | "code" | "closed" | "ask";
  board: boolean;
  code: string;
  /** Players sit down only at tables the house accepted. */
  tavern: boolean;
  places: string[];
  /** How much each DM's pictures may take, in MB; 0 is no limit. */
  space_mb: number;
}

export interface SpaceCampaign {
  id: string;
  name: string;
  bytes: number;
  created_at: string;
  last_opened: string | null;
  last_played: string | null;
  in_use: boolean;
}

export interface SpaceDm {
  id: string;
  last_seen: string | null;
  /** null: like everybody. */
  space_mb: number | null;
  limit_mb: number;
  bytes: number;
  shelf_bytes: number;
  campaigns: SpaceCampaign[];
}

/** How full the computer is, and with whose things. */
export interface HouseSpace {
  disk_total: number;
  disk_free: number;
  low: boolean;
  used: number;
  space_mb: number;
  /** Before this day nobody wrote visits down. */
  visits_since: string | null;
  leftovers: { files: number; bytes: number };
  dms: SpaceDm[];
}

export interface MySpace {
  limit_mb: number;
  bytes: number;
  shelf_bytes: number;
  campaigns: Record<string, number>;
  notices: { at: string; removed: string }[];
}

/** A table for one night, in tavern mode. */
export interface Booking {
  id: string;
  campaign_id: string | null;
  user_id: string | null;
  title: string;
  dm: string;
  kind: "party" | "open";
  status: "asked" | "approved" | "refused" | "cancelled" | "closed";
  starts_at: string;
  hours: number;
  people: number;
  note: string;
  reply: string;
  place: string;
  over: boolean;
  seated: number;
  dm_here: boolean;
}

export type PastTable = Pick<Booking, "id" | "title" | "dm" | "kind" | "starts_at" | "hours" | "people" | "place" | "status">;

export interface MyTable {
  tavern: boolean;
  /** Players may come in now. */
  open: boolean;
  paused: boolean;
  /** Needs no yes from the house. */
  skips: boolean;
  tables: Booking[];
  reserved: Booking[];
}

export interface HouseUser {
  id: string;
  email: string;
  display_name: string;
  is_admin: boolean;
  campaigns: number;
  status: "active" | "pending" | "paused";
  trusted: boolean;
  about: string;
  created_at: string;
}

export interface OpenTable {
  name: string;
  dm: string;
  blurb: string;
  when: string;
  level: string;
  seats: number;
  free: number;
  token: string;
  dm_here: boolean;
  /** In tavern mode. */
  starts_at: string | null;
  place: string;
}

export interface Tonight {
  name: string;
  board: boolean;
  lan_address: string | null;
  tables: OpenTable[];
}

export interface Adventure {
  id: string;
  name: string;
  description: string;
  lang: string;
  heroes: number;
  maps: number;
  built_in: boolean;
  by: string;
  mine: boolean;
}
