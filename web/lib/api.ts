// Typed REST client for the GameTable API.
import type {
  Adventure,
  BestiaryEntry,
  Booking,
  Campaign,
  Card,
  CardLocation,
  CombatDM,
  CombatPublic,
  Creature,
  DiceRoll,
  GalleryImage,
  GameMap,
  House,
  HouseSettings,
  HouseSpace,
  HouseUser,
  MySpace,
  MyTable,
  Note,
  PastTable,
  PlayerState,
  ScreenSettings,
  ScreenView,
  Seat,
  SeatClaim,
  ShareLink,
  Token,
  Tonight,
  TvScreen,
  User,
} from "./types";
import { tr, trServer } from "./i18n";

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/i;
export const isLoopback = (hostname: string) => LOOPBACK.test(hostname);

/** The server is always at /api of the address this page was opened with (see next.config.js). */
export const API_URL = typeof window === "undefined" ? "" : `${window.location.origin}/api`;

const TOKEN_KEY = "gametable_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore storage errors (private mode etc.) */
  }
}

/** Resolve a stored media path (e.g. "/media/<cid>/<file>") to a full URL. */
export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return path.startsWith("http") ? path : `${API_URL}${path}`;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** FastAPI validation errors arrive as a list of {loc, msg}; turn them into a sentence. */
function readableDetail(detail: unknown): string {
  if (typeof detail === "string") return trServer(detail);
  if (Array.isArray(detail)) {
    return detail
      .map((d) => {
        const field = Array.isArray(d?.loc) ? String(d.loc[d.loc.length - 1]).replace(/_/g, " ") : "";
        const name = field && tr(`${field[0].toUpperCase()}${field.slice(1)}`);
        const msg = trServer(String(d?.msg ?? "is invalid").replace(/^Value error, /, "").replace(/^(value is not a valid email address).*/, "$1"));
        return name && field !== "body" ? `${name}: ${msg}` : msg;
      })
      .join(" · ");
  }
  return tr("Something went wrong");
}

async function request<T>(path: string, opts: RequestInit = {}, auth = true): Promise<T> {
  const headers = new Headers(opts.headers);
  if (auth) {
    const token = getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }
  const isForm = opts.body instanceof FormData;
  if (!isForm && opts.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`${API_URL}${path}`, { ...opts, headers });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const j = await res.json();
      detail = j.detail ?? detail;
    } catch {
      /* non-JSON error */
    }
    throw new ApiError(res.status, readableDetail(detail));
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function playPath(path: string, shareToken: string, claimToken?: string | null): string {
  return `${path}?share_token=${encodeURIComponent(shareToken)}` + (claimToken ? `&claim_token=${encodeURIComponent(claimToken)}` : "");
}

interface AuthResponse {
  access_token: string;
  user: User;
}

export const api = {
  // --- Auth ---
  async register(email: string, password: string, display_name: string, code = "", about = ""): Promise<AuthResponse | null> {
    return request("/auth/register", { method: "POST", body: JSON.stringify({ email, password, display_name, code, about }) }, false);
  },
  async login(email: string, password: string): Promise<AuthResponse> {
    return request("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }, false);
  },
  async me(): Promise<User> {
    return request("/auth/me");
  },

  changePassword: (current: string, next: string) =>
    request<AuthResponse>("/auth/password", { method: "POST", body: JSON.stringify({ current, new: next }) }),

  // --- The house: its name, its DMs, and the tables open tonight ---
  house: () => request<House>("/house", {}, false),
  tonight: () => request<Tonight>("/tonight", {}, false),
  houseSettings: () => request<HouseSettings>("/house/settings"),
  updateHouse: (data: Partial<HouseSettings>) => request<HouseSettings>("/house/settings", { method: "PATCH", body: JSON.stringify(data) }),
  newHouseCode: () => request<HouseSettings>("/house/code", { method: "POST" }),
  houseUsers: () => request<HouseUser[]>("/house/users"),
  createHouseUser: (email: string, display_name: string) =>
    request<{ email: string; password: string }>("/house/users", { method: "POST", body: JSON.stringify({ email, display_name }) }),
  resetHouseUser: (id: string) => request<{ email: string; password: string }>(`/house/users/${id}/password`, { method: "POST" }),
  updateHouseUser: (id: string, data: Partial<Pick<HouseUser, "status" | "trusted"> & { space_mb: number | null }>) => request<unknown>(`/house/users/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  houseWaiting: () => request<{ dms: number; tables: number; space: number }>("/house/waiting"),
  houseSpace: () => request<HouseSpace>("/house/space"),
  cleanSpace: () => request<{ bytes: number }>("/house/space/clean", { method: "POST" }),
  houseRemoveCampaign: (id: string) => request<void>(`/house/campaigns/${id}`, { method: "DELETE" }),
  mySpace: () => request<MySpace>("/auth/space"),
  readNotices: () => request<void>("/auth/notices", { method: "DELETE" }),
  houseTables: () => request<Booking[]>("/house/tables"),
  reserveTable: (data: Pick<Booking, "kind" | "starts_at" | "hours" | "people" | "note" | "place"> & { user_id: string }) =>
    request<Booking>("/house/tables", { method: "POST", body: JSON.stringify(data) }),
  decideTable: (id: string, data: Partial<Booking>) => request<Booking>(`/house/tables/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  houseHistory: (since: string, until: string) => request<PastTable[]>(`/house/history?since=${encodeURIComponent(since)}&until=${encodeURIComponent(until)}`),
  myTable: (campaignId: string) => request<MyTable>(`/campaigns/${campaignId}/table`),
  askTable: (campaignId: string, data: Pick<Booking, "kind" | "starts_at" | "hours" | "people" | "note">) =>
    request<Booking>(`/campaigns/${campaignId}/table`, { method: "POST", body: JSON.stringify(data) }),
  useTable: (campaignId: string, id: string) => request<Booking>(`/campaigns/${campaignId}/table/${id}/use`, { method: "POST" }),
  cancelTable: (campaignId: string, id: string) => request<void>(`/campaigns/${campaignId}/table/${id}`, { method: "DELETE" }),
  deleteHouseUser: (id: string) => request<void>(`/house/users/${id}`, { method: "DELETE" }),

  // --- Adventures ready to start ---
  library: () => request<Adventure[]>("/library"),
  startAdventure: (id: string) => request<Campaign>(`/library/${id}/start`, { method: "POST" }),
  shareAdventure: (campaignId: string) => request<{ id: string }>("/library", { method: "POST", body: JSON.stringify({ campaign_id: campaignId }) }),
  unshareAdventure: (id: string) => request<void>(`/library/${id}`, { method: "DELETE" }),

  // --- Screens (a TV as the table) ---
  newScreen: () => request<{ code: string; secret: string }>("/screens", { method: "POST" }, false),
  screenState: (secret: string) =>
    request<{ code: string; connected: boolean; held: string | null; house: string; board: boolean }>(`/screens/state?secret=${encodeURIComponent(secret)}`, {}, false),
  listScreens: (campaignId: string) => request<TvScreen[]>(`/campaigns/${campaignId}/screens`),
  connectScreen: (campaignId: string, code: string, name: string) =>
    request<TvScreen & { secret?: string }>(`/campaigns/${campaignId}/screens`, { method: "POST", body: JSON.stringify({ code, name }) }),
  updateScreen: (campaignId: string, id: string, data: { name?: string; settings?: Partial<ScreenSettings>; view?: Partial<ScreenView> }) =>
    request<TvScreen>(`/campaigns/${campaignId}/screens/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  disconnectScreen: (campaignId: string, id: string) => request<void>(`/campaigns/${campaignId}/screens/${id}`, { method: "DELETE" }),

  // --- Campaigns ---
  listCampaigns: () => request<Campaign[]>("/campaigns"),
  createCampaign: (name: string, description = "") =>
    request<Campaign>("/campaigns", { method: "POST", body: JSON.stringify({ name, description }) }),
  getCampaign: (id: string) => request<Campaign>(`/campaigns/${id}`),
  updateCampaign: (id: string, data: Partial<Campaign>) =>
    request<Campaign>(`/campaigns/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteCampaign: (id: string) => request<void>(`/campaigns/${id}`, { method: "DELETE" }),

  // --- Bundles (export / import as a .zip) ---
  /** Download a campaign as a .zip bundle (authorized fetch -> browser save). */
  async exportBundle(campaignId: string, asHouse = false): Promise<void> {
    const headers = new Headers();
    const token = getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const res = await fetch(`${API_URL}${asHouse ? "/house" : ""}/campaigns/${campaignId}/export`, { headers });
    if (!res.ok) throw new ApiError(res.status, "Export failed");
    const blob = await res.blob();
    const cd = res.headers.get("Content-Disposition") ?? "";
    const m = cd.match(/filename="?([^"]+)"?/);
    const fname = m ? m[1] : "campaign.gtbundle.zip";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  /** Import a .zip bundle into a brand-new campaign. */
  importBundle: (file: File, name?: string) => {
    const fd = new FormData();
    fd.append("file", file);
    if (name) fd.append("name", name);
    return request<Campaign>("/campaigns/import", { method: "POST", body: fd });
  },

  // --- Maps ---
  listMaps: (campaignId: string) => request<GameMap[]>(`/campaigns/${campaignId}/maps`),
  uploadMap: (campaignId: string, name: string, file: File, width = 0, height = 0) => {
    const fd = new FormData();
    fd.append("name", name);
    fd.append("file", file);
    fd.append("width", String(width));
    fd.append("height", String(height));
    return request<GameMap>(`/campaigns/${campaignId}/maps`, { method: "POST", body: fd });
  },
  updateMap: (mapId: string, data: Partial<GameMap>) =>
    request<GameMap>(`/maps/${mapId}`, { method: "PATCH", body: JSON.stringify(data) }),
  fog: (mapId: string, op: string, shape?: unknown) =>
    request<GameMap>(`/maps/${mapId}/fog`, { method: "POST", body: JSON.stringify({ op, shape }) }),
  /** Replace the revealed fog outright (used for undo). */
  fogSet: (mapId: string, revealed: unknown[]) =>
    request<GameMap>(`/maps/${mapId}/fog`, { method: "POST", body: JSON.stringify({ op: "set", shape: { revealed } }) }),
  deleteMap: (mapId: string) => request<void>(`/maps/${mapId}`, { method: "DELETE" }),

  // --- Tokens ---
  listTokens: (mapId: string) => request<Token[]>(`/maps/${mapId}/tokens`),
  createToken: (mapId: string, data: Partial<Token>) =>
    request<Token>(`/maps/${mapId}/tokens`, { method: "POST", body: JSON.stringify(data) }),
  updateToken: (tokenId: string, data: Partial<Token>) =>
    request<Token>(`/tokens/${tokenId}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteToken: (tokenId: string) => request<void>(`/tokens/${tokenId}`, { method: "DELETE" }),

  // --- Creatures ---
  listCreatures: (campaignId: string) => request<Creature[]>(`/campaigns/${campaignId}/creatures`),
  createCreature: (campaignId: string, data: Partial<Creature>) =>
    request<Creature>(`/campaigns/${campaignId}/creatures`, { method: "POST", body: JSON.stringify(data) }),
  updateCreature: (creatureId: string, data: Partial<Creature>) =>
    request<Creature>(`/creatures/${creatureId}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteCreature: (creatureId: string) => request<void>(`/creatures/${creatureId}`, { method: "DELETE" }),
  uploadCreatureImage: (creatureId: string, kind: "token" | "display" | "hidden", file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<Creature>(`/creatures/${creatureId}/${kind}-image`, { method: "PUT", body: fd });
  },

  // --- Cards (DM side: sees every card, secrets included) ---
  getCombat: (campaignId: string) => request<CombatDM | null>(`/campaigns/${campaignId}/combat`),
  setCombat: (campaignId: string, state: CombatDM) =>
    request<CombatDM>(`/campaigns/${campaignId}/combat`, { method: "PUT", body: JSON.stringify(state) }),
  endCombat: (campaignId: string) => request<void>(`/campaigns/${campaignId}/combat`, { method: "DELETE" }),
  listCards: (campaignId: string) => request<Card[]>(`/campaigns/${campaignId}/cards`),
  createCard: (campaignId: string, data: Partial<Card>) =>
    request<Card>(`/campaigns/${campaignId}/cards`, { method: "POST", body: JSON.stringify(data) }),
  updateCard: (campaignId: string, cardId: string, data: Partial<Card>) =>
    request<Card>(`/campaigns/${campaignId}/cards/${cardId}`, { method: "PATCH", body: JSON.stringify(data) }),
  moveCard: (campaignId: string, cardId: string, location: CardLocation, holderSeatId?: string | null) =>
    request<Card>(`/campaigns/${campaignId}/cards/${cardId}/move`, { method: "POST", body: JSON.stringify({ location, holder_seat_id: holderSeatId ?? null }) }),
  duplicateCard: (campaignId: string, cardId: string) =>
    request<Card>(`/campaigns/${campaignId}/cards/${cardId}/duplicate`, { method: "POST" }),
  uploadCardImage: (campaignId: string, cardId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<Card>(`/campaigns/${campaignId}/cards/${cardId}/image`, { method: "PUT", body: fd });
  },
  clearCardImage: (campaignId: string, cardId: string) =>
    request<Card>(`/campaigns/${campaignId}/cards/${cardId}/image`, { method: "DELETE" }),
  deleteCard: (campaignId: string, cardId: string) =>
    request<void>(`/campaigns/${campaignId}/cards/${cardId}`, { method: "DELETE" }),

  // --- Notes (DM-authored; hidden = DM-only, public = player handout) ---
  listNotes: (campaignId: string) => request<Note[]>(`/campaigns/${campaignId}/notes`),
  createNote: (campaignId: string, data: Partial<Note>) =>
    request<Note>(`/campaigns/${campaignId}/notes`, { method: "POST", body: JSON.stringify(data) }),
  updateNote: (campaignId: string, noteId: string, data: Partial<Note>) =>
    request<Note>(`/campaigns/${campaignId}/notes/${noteId}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteNote: (campaignId: string, noteId: string) =>
    request<void>(`/campaigns/${campaignId}/notes/${noteId}`, { method: "DELETE" }),

  // --- Bestiary (cross-DM shared creature library) ---
  listBestiary: (q?: string) =>
    request<BestiaryEntry[]>(`/bestiary${q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`),
  copyFromBestiary: (creatureId: string, campaignId: string) =>
    request<Creature>(`/bestiary/${creatureId}/copy`, {
      method: "POST",
      body: JSON.stringify({ campaign_id: campaignId }),
    }),

  // --- Dice ---
  dmRoll: (campaignId: string, formula: string, visibility: string, label?: string) =>
    request<DiceRoll>(`/campaigns/${campaignId}/roll`, { method: "POST", body: JSON.stringify({ formula, visibility, label }) }),
  dmDiceLog: (campaignId: string) => request<DiceRoll[]>(`/campaigns/${campaignId}/dice`),

  // --- Seats (DM view: who has claimed which character) ---
  listSeats: (campaignId: string) => request<Seat[]>(`/campaigns/${campaignId}/seats`),
  resetSeat: (campaignId: string, seatId: string) =>
    request<Seat>(`/campaigns/${campaignId}/seats/${seatId}/reset`, { method: "POST" }),

  // --- Share links ---
  networkAddresses: () => request<{ addresses: string[]; source: string | null; in_docker: boolean }>(`/network/addresses`),
  listShareLinks: (campaignId: string) => request<ShareLink[]>(`/campaigns/${campaignId}/share-links`),
  createShareLink: (campaignId: string, label = "") =>
    request<ShareLink>(`/campaigns/${campaignId}/share-links`, { method: "POST", body: JSON.stringify({ label, kind: "shared" }) }),
  revokeShareLink: (campaignId: string, linkId: string) =>
    request<void>(`/campaigns/${campaignId}/share-links/${linkId}`, { method: "DELETE" }),

  // --- Gallery ---
  listGallery: (campaignId: string) => request<GalleryImage[]>(`/campaigns/${campaignId}/gallery`),
  uploadGallery: (campaignId: string, name: string, file: File) => {
    const fd = new FormData();
    fd.append("name", name);
    fd.append("file", file);
    return request<GalleryImage>(`/campaigns/${campaignId}/gallery`, { method: "POST", body: fd });
  },
  shareImage: (campaignId: string, imageId: string) =>
    request<GalleryImage>(`/campaigns/${campaignId}/gallery/${imageId}/share`, { method: "POST" }),
  unshareImage: (campaignId: string, imageId: string) =>
    request<void>(`/campaigns/${campaignId}/gallery/${imageId}/unshare`, { method: "POST" }),
  deleteGallery: (campaignId: string, imageId: string) =>
    request<void>(`/campaigns/${campaignId}/gallery/${imageId}`, { method: "DELETE" }),

  // --- Player (share-token scoped) ---
  playerState: (shareToken: string, claimToken?: string | null) =>
    request<PlayerState>(
      `/play/state?share_token=${encodeURIComponent(shareToken)}` +
        (claimToken ? `&claim_token=${encodeURIComponent(claimToken)}` : ""),
      {},
      false,
    ),
  // Seats: list the table's characters, claim one, or release it.
  playerSeats: (shareToken: string) =>
    request<Seat[]>(`/play/seats?share_token=${encodeURIComponent(shareToken)}`, {}, false),
  claimSeat: (shareToken: string, seatId: string, playerName: string) =>
    request<SeatClaim>(`/play/seats/${seatId}/claim?share_token=${encodeURIComponent(shareToken)}`, {
      method: "POST",
      body: JSON.stringify({ player_name: playerName }),
    }, false),
  releaseSeat: (shareToken: string, claimToken: string) =>
    request<{ ok: boolean }>(`/play/seats/release?share_token=${encodeURIComponent(shareToken)}`, {
      method: "POST",
      body: JSON.stringify({ claim_token: claimToken }),
    }, false),
  playerCreature: (shareToken: string, creatureId: string) =>
    request<Creature>(`/play/creatures/${creatureId}?share_token=${encodeURIComponent(shareToken)}`, {}, false),
  playerNotes: (shareToken: string) => request<Note[]>(`/play/notes?share_token=${encodeURIComponent(shareToken)}`, {}, false),
  // --- Cards, player side: share link + (optional) the character this browser plays ---
  playerCards: (shareToken: string, claimToken?: string | null) => request<Card[]>(playPath("/play/cards", shareToken, claimToken), {}, false),
  playerCreateCard: (shareToken: string, claimToken: string | null | undefined, data: Partial<Card>) =>
    request<Card>(playPath("/play/cards", shareToken, claimToken), { method: "POST", body: JSON.stringify(data) }, false),
  playerUpdateCard: (shareToken: string, claimToken: string | null | undefined, cardId: string, data: Partial<Card>) =>
    request<Card>(playPath(`/play/cards/${cardId}`, shareToken, claimToken), { method: "PATCH", body: JSON.stringify(data) }, false),
  playerMoveCard: (shareToken: string, claimToken: string | null | undefined, cardId: string, to: "me" | "party" | "seat" | "dm", seatId?: string) =>
    request<Card>(playPath(`/play/cards/${cardId}/move`, shareToken, claimToken), { method: "POST", body: JSON.stringify({ to, seat_id: seatId ?? null }) }, false),
  playerCardImage: (shareToken: string, claimToken: string | null | undefined, cardId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<Card>(playPath(`/play/cards/${cardId}/image`, shareToken, claimToken), { method: "PUT", body: fd }, false);
  },
  playerDeleteCard: (shareToken: string, claimToken: string | null | undefined, cardId: string) =>
    request<void>(playPath(`/play/cards/${cardId}`, shareToken, claimToken), { method: "DELETE" }, false),
  playerCombat: (shareToken: string) => request<CombatPublic | null>(playPath("/play/combat", shareToken), {}, false),
  playerRollInitiative: (shareToken: string, claimToken: string | null | undefined, bonus: number) =>
    request<{ total: number; combat: CombatPublic }>(playPath("/play/combat/initiative", shareToken, claimToken), { method: "POST", body: JSON.stringify({ bonus }) }, false),
  playerTokenStatus: (shareToken: string, claimToken: string | null | undefined, tokenId: string, data: { hp?: number | null; hp_max?: number | null; conditions?: string[] }) =>
    request<Token>(playPath(`/play/tokens/${tokenId}/status`, shareToken, claimToken), { method: "POST", body: JSON.stringify(data) }, false),
  playerDiceLog: (shareToken: string) => request<DiceRoll[]>(`/play/dice?share_token=${encodeURIComponent(shareToken)}`, {}, false),
  playerRoll: (shareToken: string, formula: string, visibility: string, player_name: string, label?: string, claimToken?: string | null) =>
    request<DiceRoll>(playPath("/play/roll", shareToken, claimToken), {
      method: "POST",
      body: JSON.stringify({ formula, visibility, player_name, label }),
    }, false),
};
