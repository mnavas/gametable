"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BestiaryBrowser from "../../../components/BestiaryBrowser";
import { CardEditor, KINDS, KIND_ORDER, cardEventText, glyphFor, placeLabel, type CardDraft } from "../../../components/Cards";
import CreatureEditor from "../../../components/CreatureEditor";
import DicePanel from "../../../components/DicePanel";
import InvitePopover from "../../../components/InvitePopover";
import GridPanel, { gridFromBox, gridFromName, type GridFields } from "../../../components/GridPanel";
import ScreenPanel from "../../../components/ScreenPanel";
import NotesEditor from "../../../components/NotesEditor";
import { CombatSetup, StatusEditor, TurnStrip, stepTurn } from "../../../components/Combat";
import { snapToGrid, type CanvasTool, type Ping, type Rect } from "../../../components/TableCanvas";
import { ConnectionDot, Logo, ShortcutSheet, friendlyError, isTyping, useUI } from "../../../components/ui";
import { ApiError, api, getToken, mediaUrl } from "../../../lib/api";
import type { Campaign, Card, CardEvent, CardKind, CombatDM, Creature, DiceRoll, FogShape, GalleryImage, GameMap, Note, ScreenSettings, ScreenView, Seat, Token, TvScreen, Viewer } from "../../../lib/types";
import { tr } from "../../../lib/i18n";
import { dmSocketUrl, useWS, type WSMessage } from "../../../lib/useWS";

const TableCanvas = dynamic(() => import("../../../components/TableCanvas"), { ssr: false });

const CREATURE_MIME = "application/x-gametable-creature";

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [...list, item];
  const copy = [...list];
  copy[i] = item;
  return copy;
}

function readImageSize(file: File): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = url;
  });
}

const baseName = (f: File) => f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || tr("Untitled");

type LibTab = "creatures" | "maps" | "images" | "notes" | "cards";
type CardFilter = "all" | "dm" | "party" | "seat";
interface UndoEntry {
  label: string;
  run: () => Promise<void>;
}

const SHORTCUTS = [
  {
    title: tr("Tools"),
    keys: [
      ["V", tr("Select & move")],
      ["R", tr("Reveal fog")],
      ["C", tr("Cover with fog")],
      ["T", tr("Aim the table screen")],
      ["Esc", tr("Back to Select / deselect")],
    ] as [string, string][],
  },
  {
    title: tr("Selected token"),
    keys: [
      ["H", tr("Hide / show to players")],
      ["Del", tr("Remove from map")],
      ["E", tr("Edit creature")],
      ["[ ]", tr("Smaller / bigger")],
    ] as [string, string][],
  },
  {
    title: tr("Map"),
    keys: [
      [tr("Drag"), tr("Pan (empty space)")],
      [tr("Wheel"), tr("Zoom")],
      ["+ −", tr("Zoom in / out")],
      ["0", tr("Fit map")],
      [tr("Alt+drag"), tr("Move a token without grid snap")],
      [tr("Alt+click"), tr("Ping — everyone sees it")],
      [tr("Shift+Alt+click"), tr("Look here — moves every player's view")],
      [tr("Hold"), tr("Ping on a touch screen")],
    ] as [string, string][],
  },
  {
    title: tr("Combat"),
    keys: [
      ["N", tr("Next turn")],
      ["Shift+N", tr("Previous turn")],
    ] as [string, string][],
  },
  {
    title: tr("General"),
    keys: [
      ["Ctrl Z", tr("Undo")],
      ["I", tr("Invite players")],
      ["?", tr("This sheet")],
    ] as [string, string][],
  },
];

export default function DMSessionPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const campaignId = params.id;
  const { toast, confirm } = useUI();

  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [maps, setMaps] = useState<GameMap[]>([]);
  const [activeMap, setActiveMap] = useState<GameMap | null>(null);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [creatures, setCreatures] = useState<Creature[]>([]);
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [rolls, setRolls] = useState<DiceRoll[]>([]);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [editingCard, setEditingCard] = useState<{ card: Card | null; kind: CardKind } | null>(null);
  const [cardFilter, setCardFilter] = useState<CardFilter>("all");
  const seatsRef = useRef<Seat[]>([]);
  seatsRef.current = seats;

  const [tab, setTab] = useState<LibTab>("creatures");
  const [tool, setTool] = useState<CanvasTool>("select");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingCreature, setEditingCreature] = useState<Creature | null>(null);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [showBestiary, setShowBestiary] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [combat, setCombatState] = useState<CombatDM | null>(null);
  const [showCombat, setShowCombat] = useState(false);
  const [pings, setPings] = useState<Ping[]>([]);
  const [screens, setScreens] = useState<TvScreen[]>([]);
  const [showScreens, setShowScreens] = useState(false);
  const [grid, setGrid] = useState<GridFields | null>(null); // being changed, not saved yet
  const [gridCells, setGridCells] = useState(5);
  const [drawer, setDrawer] = useState<"left" | "right" | null>(null); // side panels on a tablet or phone
  const viewCenter = useRef<(() => { x: number; y: number }) | null>(null);

  const creatureById = useMemo(() => new Map(creatures.map((c) => [c.id, c])), [creatures]);
  const selected = tokens.find((t) => t.id === selectedId) ?? null;
  const sharedImage = gallery.find((g) => g.is_shared) ?? null;
  const jwt = getToken();

  // ---------------------------------------------------------------- undo ---
  const undoStack = useRef<UndoEntry[]>([]);
  const pushUndo = useCallback(
    (label: string, run: () => Promise<void>, message?: string) => {
      const entry = { label, run };
      undoStack.current = [...undoStack.current.slice(-49), entry];
      toast(message ?? label, {
        action: {
          label: tr("Undo"),
          run: () => {
            undoStack.current = undoStack.current.filter((e) => e !== entry);
            entry.run().catch((err) => toast(friendlyError(err, tr("Couldn't undo.")), { kind: "error" }));
          },
        },
      });
    },
    [toast],
  );
  const undo = useCallback(async () => {
    const entry = undoStack.current.pop();
    if (!entry) {
      toast(tr("Nothing to undo"));
      return;
    }
    try {
      await entry.run();
      toast(tr("Undone · {0}", entry.label));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't undo.")), { kind: "error" });
    }
  }, [toast]);

  // ----------------------------------------------------------- live sync ---
  const activeMapId = useRef<string | null>(null);
  activeMapId.current = activeMap?.id ?? null;

  const onMessage = useCallback((msg: WSMessage) => {
    switch (msg.type) {
      case "presence":
        setViewers((msg.viewers as Viewer[]) ?? []);
        break;
      case "seats":
        setSeats((msg.seats as Seat[]) ?? []);
        break;
      case "token_upsert":
      case "token_move": {
        const t = msg.token as Token;
        if (!t.map_id || t.map_id === activeMapId.current) setTokens((prev) => upsert(prev, t));
        break;
      }
      case "screens":
        setScreens(msg.screens as TvScreen[]);
        break;
      case "screen_rect":
        setScreens((prev) => prev.map((s) => (s.id === msg.id ? { ...s, rect: msg.rect as Rect | null } : s)));
        break;
      case "map_update": {
        const change = msg.map as Partial<GameMap>;
        setActiveMap((m) => (m && m.id === msg.map_id ? { ...m, ...change } : m));
        setMaps((ms) => ms.map((m) => (m.id === msg.map_id ? { ...m, ...change } : m)));
        break;
      }
      case "token_delete":
        setTokens((prev) => prev.filter((t) => t.id !== msg.token_id));
        break;
      case "dice_roll":
        setRolls((prev) => [msg.roll as DiceRoll, ...prev]);
        break;
      case "fog":
        setActiveMap((m) => (m && m.id === msg.map_id ? { ...m, fog: msg.fog as GameMap["fog"] } : m));
        break;
      case "state":
        if (Array.isArray(msg.cards)) setCards(msg.cards as Card[]);
        if ("combat" in msg) setCombatState((msg.combat as CombatDM | null) ?? null);
        break;
      case "combat":
        setCombatState((msg.combat as CombatDM | null) ?? null);
        break;
      case "ping": {
        const p: Ping = { id: Math.random(), x: Number(msg.x), y: Number(msg.y), color: String(msg.color || "#fbbf24"), name: String(msg.name || ""), at: performance.now() };
        setPings((prev) => [...prev.filter((q) => p.at - q.at < 3000), p]);
        break;
      }
      case "cards": {
        setCards((msg.cards as Card[]) ?? []);
        const ev = msg.event as CardEvent | undefined;
        const line = ev && cardEventText(ev, seatsRef.current, { dm: true });
        if (line) toast(line, { action: { label: tr("Cards"), run: () => setTab("cards") } });
        break;
      }
    }
  }, [toast]);
  const { status, send } = useWS(jwt ? dmSocketUrl(campaignId, jwt) : null, onMessage);

  // ------------------------------------------------------- table screens ---
  const screensRef = useRef(screens);
  screensRef.current = screens;
  const live = screens.filter((s) => s.online && s.rect);
  /** The screen the 🎯 tool aims: the one not showing everything, else the first. */
  const aimed = live.find((s) => s.view.mode !== "fit") ?? live[0] ?? null;
  const aimedRef = useRef(aimed);
  aimedRef.current = aimed;

  const updateScreen = useCallback(async (id: string, data: { name?: string; settings?: Partial<ScreenSettings>; view?: Partial<ScreenView> }) => {
    const mix = (s: TvScreen): TvScreen => ({ ...s, settings: { ...s.settings, ...data.settings }, view: { ...s.view, ...data.view } });
    setScreens((prev) => prev.map((s) => (s.id === id ? mix(s) : s)));
    try {
      await api.updateScreen(campaignId, id, data);
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't change the screen.")), { kind: "error" });
      setScreens(await api.listScreens(campaignId).catch(() => screensRef.current));
    }
  }, [campaignId, toast]);

  // Dragging the frame moves it at once here, and a few times a second on the TV.
  const aimTimer = useRef<number | undefined>(undefined);
  function aimAt(x: number, y: number, done: boolean) {
    const s = aimedRef.current;
    if (!s?.rect) return;
    setScreens((prev) => prev.map((q) => (q.id === s.id && q.rect ? { ...q, rect: { ...q.rect, x: x - q.rect.w / 2, y: y - q.rect.h / 2 } } : q)));
    const go = () => {
      aimTimer.current = undefined;
      void updateScreen(s.id, { view: { x, y } });
    };
    if (done) {
      window.clearTimeout(aimTimer.current);
      go();
    } else if (aimTimer.current === undefined) aimTimer.current = window.setTimeout(go, 160);
  }

  function setScreenMode(s: TvScreen, mode: ScreenView["mode"]) {
    if (mode === "fit") {
      void updateScreen(s.id, { view: { mode } });
      setTool((t) => (t === "screen" ? "select" : t));
      return;
    }
    // Start from what it shows now, so nothing jumps.
    const c = s.view.x != null && s.view.y != null ? { x: s.view.x, y: s.view.y } : s.rect ? { x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2 } : { x: (activeMap?.width ?? 0) / 2, y: (activeMap?.height ?? 0) / 2 };
    const box = mode === "area" && !(s.view.w && s.view.h) && s.rect ? { w: s.rect.w, h: s.rect.h } : {};
    void updateScreen(s.id, { view: { mode, ...c, ...box } });
    setTool("screen");
    setSelectedId(null);
  }

  function onBox(t: CanvasTool, box: Rect) {
    if (t === "grid") {
      if (box.w / gridCells < 4) return;
      setGrid((g) => (g ? { ...g, ...gridFromBox(box, gridCells) } : g));
    } else if (t === "screen" && aimedRef.current && box.w > 10 && box.h > 10) {
      void updateScreen(aimedRef.current.id, { view: { mode: "area", x: box.x + box.w / 2, y: box.y + box.h / 2, w: box.w, h: box.h } });
    }
  }

  // ---------------------------------------------------------------- grid ---
  function editGrid(m: GameMap) {
    setGrid({ grid_type: m.grid_type, grid_size: m.grid_size, grid_offset_x: m.grid_offset_x, grid_offset_y: m.grid_offset_y, grid_color: m.grid_color });
    setTool("grid");
    setSelectedId(null);
    setDrawer(null);
    setShowScreens(false);
  }
  async function saveGrid() {
    if (!activeMap || !grid) return;
    try {
      const m = await api.updateMap(activeMap.id, grid);
      setActiveMap((cur) => (cur?.id === m.id ? { ...cur, ...grid } : cur));
      setMaps((ms) => ms.map((x) => (x.id === m.id ? { ...x, ...grid } : x)));
      closeGrid();
      toast(tr("Squares saved"), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't save the squares.")), { kind: "error" });
    }
  }
  function closeGrid() {
    setGrid(null);
    setTool("select");
  }
  const shownMap = useMemo(() => (activeMap && grid ? { ...activeMap, ...grid } : activeMap), [activeMap, grid]);

  // -------------------------------------------------------------- combat ---
  const combatRef = useRef(combat);
  combatRef.current = combat;
  async function saveCombat(next: CombatDM) {
    setCombatState(next); // the strip moves now; the server echoes it back
    try {
      setCombatState(await api.setCombat(campaignId, next));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't update the fight.")), { kind: "error" });
    }
  }
  function nextTurn(dir: 1 | -1) {
    const c = combatRef.current;
    if (!c) return;
    const n = stepTurn(c, dir);
    if (n.round !== c.round && dir === 1) toast(tr("Round {0}", n.round), { kind: "ok" });
    saveCombat(n);
  }
  async function endCombat() {
    const prev = combatRef.current;
    if (!prev) return;
    try {
      await api.endCombat(campaignId);
      setCombatState(null);
      pushUndo(tr("End the fight"), async () => {
        setCombatState(await api.setCombat(campaignId, prev));
      }, tr("The fight is over · round {0}", prev.round));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't end the fight.")), { kind: "error" });
    }
  }
  const activeEntry = combat?.entries[combat.turn] ?? null;

  async function setTokenStatus(t: Token, patch: { hp?: number | null; hp_max?: number | null; conditions?: string[] }) {
    setTokens((prev) => prev.map((x) => (x.id === t.id ? { ...x, ...patch } : x)));
    try {
      const u = await api.updateToken(t.id, patch);
      setTokens((prev) => upsert(prev, u));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't save that.")), { kind: "error" });
    }
  }

  // -------------------------------------------------------- initial load ---
  const load = useCallback(async () => {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    setLoadError(null);
    try {
      const [c, ms, cr, gal, nts, sts, dice, scr] = await Promise.all([
        api.getCampaign(campaignId),
        api.listMaps(campaignId),
        api.listCreatures(campaignId),
        api.listGallery(campaignId),
        api.listNotes(campaignId),
        api.listSeats(campaignId),
        api.dmDiceLog(campaignId),
        api.listScreens(campaignId),
      ]);
      setScreens(scr);
      setCampaign(c);
      setMaps(ms);
      setCreatures(cr);
      setGallery(gal);
      setNotes(nts);
      setSeats(sts);
      setRolls(dice);
      const am = ms.find((m) => m.id === c.active_map_id) ?? null;
      if (am) {
        setActiveMap(am);
        setTokens(await api.listTokens(am.id));
      } else {
        setTab("maps");
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else if (err instanceof ApiError && err.status === 404) {
        toast(tr("That campaign doesn't exist, or isn't yours."), { kind: "error" });
        router.push("/campaigns");
      } else setLoadError(friendlyError(err, tr("Couldn't open this campaign.")));
    }
  }, [campaignId, router, toast]);

  useEffect(() => {
    load();
  }, [load]);

  // ---------------------------------------------------------------- maps ---
  async function selectMap(m: GameMap, announce = true) {
    if (m.id === activeMap?.id) return;
    setSelectedId(null);
    closeGrid();
    setActiveMap(m);
    // The TV can't keep looking at a spot of the map before.
    for (const s of screensRef.current) if (s.view.mode !== "fit") void updateScreen(s.id, { view: { mode: s.view.mode === "area" ? "fit" : "inch", x: null, y: null, w: null, h: null } });
    try {
      setTokens(await api.listTokens(m.id));
      setCampaign(await api.updateCampaign(campaignId, { active_map_id: m.id }));
      if (announce) toast(tr("Players now see · {0}", m.name), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't switch maps.")), { kind: "error" });
    }
  }

  async function uploadMap(file: File) {
    if (!file.type.startsWith("image/")) {
      toast(tr("“{0}” isn't an image — maps can be PNG, JPG or WebP.", file.name), { kind: "error" });
      return;
    }
    setBusy("map");
    try {
      const { w, h } = await readImageSize(file);
      let m = await api.uploadMap(campaignId, baseName(file), file, w, h);
      const cell = gridFromName(file.name, w, h);
      if (cell) m = await api.updateMap(m.id, { grid_type: "square", grid_size: cell, grid_offset_x: 0, grid_offset_y: 0 }).catch(() => m);
      setMaps((prev) => [...prev, m]);
      if (!activeMap) {
        await selectMap(m, false);
        toast(tr("Map added · {0} — players see it, all under fog. Press R to reveal.", m.name), { kind: "ok", ms: 6000 });
        setTab("creatures");
      } else {
        toast(tr("Map added · {0}", m.name), { kind: "ok", action: { label: tr("Show it now"), run: () => selectMap(m) } });
      }
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't upload the map.")), { kind: "error" });
    } finally {
      setBusy(null);
    }
  }

  async function deleteMap(m: GameMap) {
    const ok = await confirm({
      title: tr("Delete map “{0}”?", m.name),
      body: tr("The map image, its fog and every token on it are removed for good."),
      confirmLabel: tr("Delete map"),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteMap(m.id);
      setMaps((prev) => prev.filter((x) => x.id !== m.id));
      if (activeMap?.id === m.id) {
        setActiveMap(null);
        setTokens([]);
      }
      toast(tr("Deleted map · {0}", m.name));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't delete the map.")), { kind: "error" });
    }
  }

  // -------------------------------------------------------------- tokens ---
  async function placeCreature(cr: Creature, at?: { x: number; y: number }) {
    if (!activeMap) {
      toast(tr("Open a map first — then drag creatures onto it."), { kind: "error" });
      return;
    }
    const raw = at ?? viewCenter.current?.() ?? { x: (activeMap.width || 600) / 2, y: (activeMap.height || 600) / 2 };
    const p = snapToGrid(activeMap, 1, raw.x, raw.y);
    try {
      const t = await api.createToken(activeMap.id, {
        creature_id: cr.id,
        label: cr.name,
        x: p.x,
        y: p.y,
        size: 1,
        color: cr.type === "player" ? "#3f7a5a" : cr.type === "npc" ? "#4b5bb5" : "#7a3b3b",
      });
      setTokens((prev) => upsert(prev, t));
      setSelectedId(t.id);
      setTool("select");
      setDrawer(null);
      toast(cr.type === "player" ? tr("Placed {0} — players can now pick this character", cr.name) : tr("Placed {0}", cr.name), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't place the token.")), { kind: "error" });
    }
  }

  async function onTokenMove(id: string, x: number, y: number) {
    const before = tokens.find((t) => t.id === id);
    setTokens((prev) => prev.map((t) => (t.id === id ? { ...t, x, y } : t)));
    try {
      await api.updateToken(id, { x, y });
      if (before) {
        undoStack.current = [
          ...undoStack.current.slice(-49),
          {
            label: tr("Move {0}", before.label || tr("token")),
            run: async () => {
              setTokens((prev) => prev.map((t) => (t.id === id ? { ...t, x: before.x, y: before.y } : t)));
              await api.updateToken(id, { x: before.x, y: before.y });
            },
          },
        ];
      }
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't move the token.")), { kind: "error" });
      if (before) setTokens((prev) => upsert(prev, before));
    }
  }

  async function toggleHidden(t: Token) {
    const next = !t.hidden_from_players;
    try {
      const upd = await api.updateToken(t.id, { hidden_from_players: next });
      setTokens((prev) => upsert(prev, upd));
      pushUndo(
        next ? tr("Hide {0}", t.label) : tr("Show {0}", t.label),
        async () => {
          const back = await api.updateToken(t.id, { hidden_from_players: !next });
          setTokens((prev) => upsert(prev, back));
        },
        next ? tr("Hidden from players · {0}", t.label) : tr("Visible to players · {0}", t.label),
      );
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't change visibility.")), { kind: "error" });
    }
  }

  async function resizeToken(t: Token, delta: number) {
    const size = Math.max(0.5, Math.min(6, (t.size || 1) + delta));
    if (size === t.size) return;
    const p = snapToGrid(activeMap, size, t.x, t.y);
    setTokens((prev) => prev.map((x) => (x.id === t.id ? { ...x, size, ...p } : x)));
    try {
      await api.updateToken(t.id, { size, x: p.x, y: p.y });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't resize the token.")), { kind: "error" });
    }
  }

  async function removeToken(t: Token) {
    if (!activeMap) return;
    const mapId = activeMap.id;
    try {
      await api.deleteToken(t.id);
      setTokens((prev) => prev.filter((x) => x.id !== t.id));
      setSelectedId(null);
      pushUndo(tr("Remove {0}", t.label || tr("token")), async () => {
        const back = await api.createToken(mapId, {
          creature_id: t.creature_id,
          label: t.label,
          x: t.x,
          y: t.y,
          size: t.size,
          color: t.color,
          hidden_from_players: t.hidden_from_players,
        });
        if (activeMapId.current === mapId) setTokens((prev) => upsert(prev, back));
      }, tr("Removed {0} from the map", t.label || tr("token")));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't remove the token.")), { kind: "error" });
    }
  }

  // ----------------------------------------------------------------- fog ---
  async function changeFog(label: string, op: () => Promise<GameMap>) {
    if (!activeMap) return;
    const mapId = activeMap.id;
    const before: FogShape[] = activeMap.fog?.revealed ?? [];
    try {
      const m = await op();
      setActiveMap((cur) => (cur && cur.id === m.id ? { ...cur, fog: m.fog } : cur));
      pushUndo(label, async () => {
        const back = await api.fogSet(mapId, before);
        setActiveMap((cur) => (cur && cur.id === back.id ? { ...cur, fog: back.fog } : cur));
      });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't change the fog.")), { kind: "error" });
    }
  }

  function onFogRect(op: "reveal" | "hide", x: number, y: number, w: number, h: number) {
    if (!activeMap || w < 3 || h < 3) return;
    changeFog(op === "reveal" ? tr("Revealed an area") : tr("Covered an area"), () =>
      api.fog(activeMap.id, op, { type: "rect", x, y, w, h }),
    );
  }
  const coverAll = () => activeMap && changeFog(tr("Covered the whole map"), () => api.fog(activeMap.id, "reset"));
  const revealAll = () =>
    activeMap &&
    changeFog(tr("Revealed the whole map"), () =>
      api.fogSet(activeMap.id, [{ type: "rect", x: 0, y: 0, w: activeMap.width || 10000, h: activeMap.height || 10000 }]),
    );

  // ------------------------------------------------------ gallery & notes ---
  async function uploadImage(file: File) {
    if (!file.type.startsWith("image/")) {
      toast(tr("“{0}” isn't an image.", file.name), { kind: "error" });
      return;
    }
    setBusy("image");
    try {
      const img = await api.uploadGallery(campaignId, baseName(file), file);
      setGallery((p) => [img, ...p]);
      toast(tr("Image added · {0}", img.name), { kind: "ok", action: { label: tr("Show to players"), run: () => toggleShowImage(img) } });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't upload the image.")), { kind: "error" });
    } finally {
      setBusy(null);
    }
  }

  async function toggleShowImage(img: GalleryImage) {
    try {
      if (img.is_shared) {
        await api.unshareImage(campaignId, img.id);
        setGallery((prev) => prev.map((g) => ({ ...g, is_shared: false })));
        toast(tr("Players are back on the map"), { kind: "ok" });
      } else {
        await api.shareImage(campaignId, img.id);
        setGallery((prev) => prev.map((g) => ({ ...g, is_shared: g.id === img.id })));
        toast(tr("Showing to players · {0}", img.name), { kind: "ok" });
      }
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't change what players see.")), { kind: "error" });
    }
  }

  async function deleteImage(img: GalleryImage) {
    const ok = await confirm({ title: tr("Delete “{0}”?", img.name), body: tr("The image is removed for good."), confirmLabel: tr("Delete image"), danger: true });
    if (!ok) return;
    try {
      await api.deleteGallery(campaignId, img.id);
      setGallery((prev) => prev.filter((g) => g.id !== img.id));
      toast(tr("Deleted · {0}", img.name));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't delete the image.")), { kind: "error" });
    }
  }

  async function moveCardTo(c: Card, location: Card["location"], seatId: string | null = null) {
    const before = { location: c.location, seat: c.holder_seat_id };
    try {
      await api.moveCard(campaignId, c.id, location, seatId);
      pushUndo(tr("Move “{0}”", c.title), async () => {
        await api.moveCard(campaignId, c.id, before.location, before.seat);
      }, location === "party" ? tr("On the party table · {0}", c.title) : location === "dm" ? tr("Back in your deck · {0}", c.title) : tr("Given to {0} · {1}", seats.find((s) => s.id === seatId)?.name ?? tr("a character"), c.title));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't move the card.")), { kind: "error" });
    }
  }

  async function saveCard(original: Card | null, d: CardDraft, image: File | null | "clear") {
    try {
      const body = { kind: d.kind, title: d.title, tagline: d.tagline, body: d.body, fields: d.fields, dm_notes: d.dm_notes };
      let c: Card;
      if (!original) {
        c = await api.createCard(campaignId, { ...body, location: d.location, holder_seat_id: d.holder_seat_id });
      } else {
        c = await api.updateCard(campaignId, original.id, body);
        if (d.location !== original.location || d.holder_seat_id !== original.holder_seat_id) {
          c = await api.moveCard(campaignId, original.id, d.location, d.holder_seat_id);
        }
      }
      if (image instanceof File) c = await api.uploadCardImage(campaignId, c.id, image);
      else if (image === "clear" && original?.image_path) c = await api.clearCardImage(campaignId, c.id);
      setCards((prev) => (prev.some((x) => x.id === c.id) ? prev.map((x) => (x.id === c.id ? c : x)) : [...prev, c]));
      setEditingCard(null);
      const where = placeLabel(c, seats, { dm: true });
      toast(!original ? tr("Made · {0} · {1}", c.title, where) : tr("Saved · {0}", c.title), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't save the card.")), { kind: "error" });
    }
  }

  async function deleteCard(c: Card) {
    try {
      await api.deleteCard(campaignId, c.id);
      setCards((prev) => prev.filter((x) => x.id !== c.id));
      setEditingCard(null);
      pushUndo(tr("Delete card “{0}”", c.title), async () => {
        await api.createCard(campaignId, {
          kind: c.kind, title: c.title, tagline: c.tagline, body: c.body, fields: c.fields, dm_notes: c.dm_notes,
          location: c.location, holder_seat_id: c.holder_seat_id, image_path: c.image_path,
        });
      }, tr("Deleted card · {0}", c.title));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't delete the card.")), { kind: "error" });
    }
  }

  async function duplicateCard(c: Card) {
    try {
      const copy = await api.duplicateCard(campaignId, c.id);
      setCards((prev) => (prev.some((x) => x.id === copy.id) ? prev : [...prev, copy]));
      setEditingCard({ card: copy, kind: copy.kind });
      toast(tr("Copied into your deck · {0}", copy.title), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't copy the card.")), { kind: "error" });
    }
  }

  async function addNote() {
    try {
      const note = await api.createNote(campaignId, { title: tr("New note"), body: "", visibility: "hidden" });
      setNotes((prev) => [...prev, note]);
      setEditingNote(note);
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't create a note.")), { kind: "error" });
    }
  }

  async function deleteNote(n: Note) {
    try {
      await api.deleteNote(campaignId, n.id);
      setNotes((prev) => prev.filter((x) => x.id !== n.id));
      pushUndo(tr("Delete note “{0}”", n.title), async () => {
        const back = await api.createNote(campaignId, { title: n.title, body: n.body, visibility: n.visibility ?? "hidden" });
        setNotes((prev) => [...prev, back]);
      }, tr("Deleted note · {0}", n.title));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't delete the note.")), { kind: "error" });
    }
  }

  async function deleteCreature(c: Creature) {
    try {
      await api.deleteCreature(c.id);
      setCreatures((prev) => prev.filter((x) => x.id !== c.id));
      setTokens((prev) => prev.map((t) => (t.creature_id === c.id ? { ...t, creature_id: null } : t)));
      toast(tr("Deleted · {0}", c.name));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't delete the creature.")), { kind: "error" });
    }
  }

  async function resetSeat(seat: Seat) {
    try {
      const upd = await api.resetSeat(campaignId, seat.id);
      setSeats((prev) => prev.map((s) => (s.id === upd.id ? upd : s)));
      toast(tr("{0} is free to pick again", seat.name), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't free that character.")), { kind: "error" });
    }
  }

  async function quickCreature(name: string) {
    try {
      const c = await api.createCreature(campaignId, { name, type: "creature", visibility: "campaign_public" });
      setCreatures((p) => [...p, c]);
      toast(tr("Created {0} — drag it onto the map, or click to add stats & art", c.name), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't create the creature.")), { kind: "error" });
    }
  }

  // ------------------------------------------------------------ keyboard ---
  const keyState = useRef({ selected, tool, editingCreature, editingNote, showBestiary, showInvite, showKeys, showCombat });
  keyState.current = { selected, tool, editingCreature, editingNote, showBestiary, showInvite, showKeys, showCombat };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = keyState.current;
      if (isTyping(e) || s.editingCreature || s.editingNote || s.showBestiary || s.showKeys) return;
      if (s.showCombat) {
        if (e.key === "Escape") setShowCombat(false);
        return;
      }
      const k = e.key;
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "z") {
        e.preventDefault();
        undo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === "?") setShowKeys(true);
      else if (k === "t" || k === "T") {
        if (aimedRef.current) {
          setTool("screen");
          setSelectedId(null);
        } else setShowScreens(true);
      }
      else if ((k === "n" || k === "N") && combatRef.current) nextTurn(e.shiftKey ? -1 : 1);
      else if (k === "v" || k === "V") setTool("select");
      else if (k === "r" || k === "R") {
        setTool("reveal");
        setSelectedId(null);
      } else if (k === "c" || k === "C") {
        setTool("cover");
        setSelectedId(null);
      } else if (k === "i" || k === "I") setShowInvite(true);
      else if (k === "Escape") {
        if (grid) closeGrid();
        else if (s.showInvite) setShowInvite(false);
        else if (drawer) setDrawer(null);
        else if (showScreens && s.tool === "select") setShowScreens(false);
        else if (s.selected) setSelectedId(null);
        else setTool("select");
      } else if (s.selected && (k === "h" || k === "H")) toggleHidden(s.selected);
      else if (s.selected && (k === "Delete" || k === "Backspace")) removeToken(s.selected);
      else if (s.selected && (k === "e" || k === "E")) {
        const cr = s.selected.creature_id ? creatureById.get(s.selected.creature_id) : null;
        if (cr) setEditingCreature(cr);
      } else if (s.selected && k === "[") resizeToken(s.selected, -0.5);
      else if (s.selected && k === "]") resizeToken(s.selected, 0.5);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // -------------------------------------------------------------- render ---
  if (loadError)
    return (
      <main className="empty" style={{ height: "100vh" }}>
        <p className="empty-title">{tr("Couldn't open this campaign")}</p>
        <span>{loadError}</span>
        <div style={{ display: "flex", gap: 8 }}>
          <Link href="/campaigns" className="btn">{tr("← Campaigns")}</Link>
          <button className="btn btn-primary" onClick={load}>{tr("Try again")}</button>
        </div>
      </main>
    );
  if (!campaign) return <main className="empty" style={{ height: "100vh" }}>{tr("Opening campaign…")}</main>;

  const playersOnline = viewers.filter((v) => !v.is_dm).length;

  return (
    <div style={{ display: "grid", gridTemplateRows: "52px 1fr", height: "100dvh", overflow: "hidden" }} className="dm">
      {/* ----------------------------------------------------------- top bar */}
      <header style={topbar}>
        <Link href="/campaigns" className="icon-btn" title={tr("All campaigns")} aria-label={tr("All campaigns")}>←</Link>
        <Logo size={24} />
        <h1 className="ellipsis" style={{ fontSize: 16, margin: 0, maxWidth: 260, minWidth: 0 }} title={campaign.name}>{campaign.name}</h1>

        <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: 14, minWidth: 0 }} className="small dm-sees">
          <span className="faint">{tr("Players see")}</span>
          {sharedImage ? (
            <>
              <span className="badge badge-accent ellipsis" style={{ maxWidth: 200 }}>🖼 {sharedImage.name}</span>
              <button className="btn btn-sm" onClick={() => toggleShowImage(sharedImage)} title={tr("Stop showing the image")}>{tr("Back to map")}</button>
            </>
          ) : activeMap ? (
            <span className="badge badge-ok ellipsis" style={{ maxWidth: 220 }}>🗺 {activeMap.name}</span>
          ) : (
            <span className="badge">{tr("nothing yet")}</span>
          )}
        </div>

        <div style={{ flex: 1 }} />
        <ConnectionDot status={status} />
        <span className="small muted" title={tr("Players connected right now")} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          👥 {playersOnline}
        </span>
        <button className="icon-btn dm-keys" title={tr("Keyboard shortcuts (?)")} onClick={() => setShowKeys(true)}>?</button>
        <button className={`btn ${showScreens ? "active" : ""}`} aria-pressed={showScreens} onClick={() => { setShowScreens((v) => !v); setShowInvite(false); }} title={tr("Show the map on a TV or projector")}>
          📺 <span className="dm-word">{tr("Table screen")}</span>{live.length > 0 && <span className="dot" style={{ background: "var(--ok)" }} />}
        </button>
        <div style={{ position: "relative" }}>
          <button className="btn btn-primary" onClick={() => setShowInvite((v) => !v)} title={tr("Share the table link with your players (I)")}>
            <span className="dm-short">👥</span><span className="dm-word">{tr("Invite players")}</span> <span className="kbd">I</span>
          </button>
          {showInvite && <InvitePopover campaign={campaign} onCampaign={setCampaign} onClose={() => setShowInvite(false)} />}
        </div>
      </header>

      <div className="dm-body">
        {drawer && <div className="dm-shade" onClick={() => setDrawer(null)} />}
        {/* ------------------------------------------------------- library */}
        <aside className={`dm-side left ${drawer === "left" ? "open" : ""}`} style={{ ...side, borderRight: "1px solid var(--line)" }}>
          <div className="tabs tabs-lib" role="tablist">
            {([
              ["creatures", tr("Creatures"), creatures.length],
              ["maps", tr("Maps"), maps.length],
              ["images", tr("Images"), gallery.length],
              ["notes", tr("Notes"), notes.length],
              ["cards", tr("Cards"), cards.length],
            ] as [LibTab, string, number][]).map(([k, label, n]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: "auto", margin: "10px -4px 0", padding: "0 4px" }}>
            {tab === "creatures" && (
              <>
                <QuickAdd placeholder={tr("New creature name…")} onAdd={quickCreature} />
                <button className="btn btn-ghost btn-sm btn-block" style={{ margin: "6px 0 8px", justifyContent: "flex-start" }} onClick={() => setShowBestiary(true)}>
                  {tr("📚 Browse the shared bestiary")}
                </button>
                {creatures.length === 0 ? (
                  <p className="faint small" style={{ padding: "8px 4px" }}>
                    {tr("No creatures yet. Type a name above, or copy one from the bestiary. Then drag it onto the map.")}
                  </p>
                ) : (
                  <>
                    {activeMap && <p className="faint" style={{ fontSize: 11.5, margin: "0 4px 6px" }}>{tr("Drag onto the map to place · click to edit")}</p>}
                    {creatures.map((cr) => (
                      <div
                        key={cr.id}
                        className="row"
                        draggable={!!activeMap}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(CREATURE_MIME, cr.id);
                          e.dataTransfer.effectAllowed = "copy";
                        }}
                        onClick={() => setEditingCreature(cr)}
                        title={tr("{0} — click to edit, drag onto the map to place", cr.name)}
                      >
                        {cr.token_image_path ? (
                           
                          <img src={mediaUrl(cr.token_image_path) ?? ""} alt="" className="thumb" draggable={false} />
                        ) : (
                          <span className="thumb">{cr.name.slice(0, 1)}</span>
                        )}
                        <span className="ellipsis" style={{ flex: 1 }}>{cr.name}</span>
                        {cr.type === "player" && <span className="badge badge-ok" title={tr("Player character — players can claim it")}>{tr("PC")}</span>}
                        {cr.type === "npc" && <span className="badge">{tr("NPC")}</span>}
                        {cr.visibility === "hidden" && <span title={tr("DM only — players can't open its info")}>🔒</span>}
                        <span className="row-actions">
                          <button
                            className="icon-btn"
                            title={activeMap ? tr("Place in the middle of the map") : tr("Open a map first")}
                            disabled={!activeMap}
                            onClick={(e) => {
                              e.stopPropagation();
                              placeCreature(cr);
                            }}
                          >
                            ＋
                          </button>
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}

            {tab === "maps" && (
              <>
                <DropTarget label={busy === "map" ? tr("Uploading map…") : tr("Drop a map image, or click to choose")} accept="image/*" onFile={uploadMap} big={maps.length === 0} />
                {maps.length === 0 && <p className="faint small" style={{ padding: "8px 4px" }}>{tr("Any battle map image works. Players see it under fog until you reveal areas.")}</p>}
                {maps.map((m) => (
                  <div key={m.id} className={`row ${activeMap?.id === m.id ? "selected" : ""}`} onClick={() => selectMap(m)} title={activeMap?.id === m.id ? tr("On the table now") : tr("Put this map on the table")}>
                    { }
                    <img src={mediaUrl(m.image_path) ?? ""} alt="" className="thumb thumb-sq" style={{ width: 44, height: 30 }} draggable={false} />
                    <span className="ellipsis" style={{ flex: 1 }}>{m.name}</span>
                    {activeMap?.id === m.id ? <span className="badge badge-ok">{tr("On table")}</span> : null}
                    <span className="row-actions">
                      <button className="icon-btn" title={tr("Set up the squares")} aria-label={tr("Set up the squares")} onClick={async (e) => { e.stopPropagation(); if (activeMap?.id !== m.id) await selectMap(m); editGrid(m); }}>▦</button>
                      <button className="icon-btn" title={tr("Delete map")} onClick={(e) => { e.stopPropagation(); deleteMap(m); }}>🗑</button>
                    </span>
                  </div>
                ))}
              </>
            )}

            {tab === "images" && (
              <>
                <DropTarget label={busy === "image" ? tr("Uploading…") : tr("Drop a handout image, or click to choose")} accept="image/*" onFile={uploadImage} big={gallery.length === 0} />
                {gallery.length === 0 && <p className="faint small" style={{ padding: "8px 4px" }}>{tr("Letters, portraits, puzzles — show one to every player with a click.")}</p>}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 4 }}>
                  {gallery.map((g) => (
                    <div key={g.id} className="card" style={{ overflow: "hidden", borderColor: g.is_shared ? "var(--accent)" : undefined, position: "relative" }}>
                      { }
                      <img src={mediaUrl(g.image_path) ?? ""} alt={g.name} style={{ width: "100%", height: 82, objectFit: "cover", display: "block" }} />
                      <div style={{ padding: "6px 8px", display: "flex", flexDirection: "column", gap: 6 }}>
                        <span className="ellipsis small" title={g.name}>{g.name}</span>
                        <div style={{ display: "flex", gap: 4 }}>
                          <button className={`btn btn-sm ${g.is_shared ? "btn-primary" : ""}`} style={{ flex: 1 }} onClick={() => toggleShowImage(g)}>
                            {g.is_shared ? tr("Showing") : tr("Show")}
                          </button>
                          <button className="icon-btn" style={{ width: 26, height: 26, fontSize: 12 }} title={tr("Delete")} onClick={() => deleteImage(g)}>🗑</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {tab === "cards" && (
              <>
                <div className="cnew" role="group" aria-label={tr("New card")}>
                  <span className="label" style={{ alignSelf: "center" }}>{tr("New")}</span>
                  {KIND_ORDER.map((k) => (
                    <button key={k} className="cnew-btn" style={{ ["--k" as string]: KINDS[k].color }} onClick={() => setEditingCard({ card: null, kind: k })} title={tr("New {0} · {1}", KINDS[k].label.toLowerCase(), KINDS[k].hint)}>
                      {KINDS[k].icon}
                    </button>
                  ))}
                </div>
                {cards.length === 0 ? (
                  <p className="faint small" style={{ padding: "6px 4px", lineHeight: 1.55 }}>
                    {tr("Cards are items, quests, spells and clues you hand to players. Make one above: it waits in your deck until you put it on the party table or give it to a character. Lock 🔒 any detail, like a selling price, and only you see it.")}
                  </p>
                ) : (
                  <>
                    <div className="cfilter" role="tablist" aria-label={tr("Show cards")}>
                      {([["all", tr("All")], ["dm", tr("Deck")], ["party", tr("Table")], ["seat", tr("Packs")]] as [CardFilter, string][])
                        .filter(([k]) => k === "all" || cardFilter === k || cards.some((c) => c.location === k)).map(([k, l]) => (
                        <button key={k} className={cardFilter === k ? "on" : ""} onClick={() => setCardFilter(k)}>
                          {l} <span className="faint">{k === "all" ? cards.length : cards.filter((c) => c.location === k).length}</span>
                        </button>
                      ))}
                    </div>
                    {cardGroups(cards, seats, cardFilter).map(([title, list]) => (
                      <div key={title}>
                        <div className="cgroup"><span>{title}</span><span>{list.length}</span></div>
                        {list.map((c) => (
                          <div key={c.id} className="row crow" onClick={() => setEditingCard({ card: c, kind: c.kind })} title={tr("{0} · {1} — click to open", c.title, placeLabel(c, seats, { dm: true }))}>
                            <span className="crow-kind" style={{ ["--k" as string]: KINDS[c.kind]?.color }}>{glyphFor(c)}</span>
                            <span style={{ flex: 1, minWidth: 0 }}>
                              <span className="ellipsis" style={{ display: "block" }}>{c.title}</span>
                              <span className="ellipsis faint" style={{ display: "block", fontSize: 11.5 }}>
                                {c.created_by_seat_id ? tr("made by {0}", seats.find((s) => s.id === c.created_by_seat_id)?.name ?? tr("a player")) : c.tagline || KINDS[c.kind]?.label}
                                {c.fields.some((f) => f.secret) || c.dm_notes ? " · 🔒" : ""}
                              </span>
                            </span>
                            {c.location === "dm" && (
                              <button className="btn btn-sm crow-quick" onClick={(e) => { e.stopPropagation(); moveCardTo(c, "party"); }} title={tr("Put it on the party table: every player sees it")}>
                                {tr("👥 Table")}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </>
                )}
              </>
            )}

            {tab === "notes" && (
              <>
                <button className="btn btn-block" onClick={addNote} style={{ marginBottom: 8 }}>{tr("＋ New note")}</button>
                {notes.length === 0 && <p className="faint small" style={{ padding: "4px" }}>{tr("Prep notes stay private. Flip one to “Player handout” and players can read it.")}</p>}
                {notes.map((n) => (
                  <div key={n.id} className="row" onClick={() => setEditingNote(n)} title={tr("Read / edit")}>
                    <span style={{ width: 22, textAlign: "center" }} title={n.visibility === "public" ? tr("Players can read this") : tr("DM only")}>
                      {n.visibility === "public" ? "👁" : "🔒"}
                    </span>
                    <span className="ellipsis" style={{ flex: 1 }}>{n.title}</span>
                    {n.visibility === "public" && <span className="badge badge-ok">{tr("shared")}</span>}
                  </div>
                ))}
              </>
            )}
          </div>
        </aside>

        {/* -------------------------------------------------------- canvas */}
        <main style={{ position: "relative", background: "var(--canvas)", minWidth: 0 }}>
          {activeMap ? (
            <>
              <TableCanvas
                map={shownMap}
                tokens={tokens}
                isDM
                frames={(aimed ? [aimed, ...live.filter((s) => s !== aimed)] : live).map((s) => ({ id: s.id, name: s.name || tr("Table"), rect: s.rect! }))}
                aimMoves={aimed?.view.mode === "inch"}
                onAim={aimAt}
                onBox={onBox}
                gridCells={gridCells}
                centerRef={viewCenter}
                tool={tool}
                selectedId={selectedId}
                tokenImage={(t) => (t.creature_id ? creatureById.get(t.creature_id)?.token_image_path ?? null : null)}
                canMoveToken={() => tool === "select"}
                onTokenMove={onTokenMove}
                onTokenClick={(t) => setSelectedId(t.id === selectedId ? null : t.id)}
                onBackgroundClick={() => setSelectedId(null)}
                onFogRect={onFogRect}
                activeTokenId={activeEntry?.token_id ?? null}
                pings={pings}
                onPing={(x, y, lead) => {
                  send({ type: "ping", x, y, lead });
                  if (lead) for (const s of screensRef.current) if (s.view.mode !== "fit") void updateScreen(s.id, { view: { x, y } });
                }}
                acceptDrag={(e) => e.dataTransfer.types.includes(CREATURE_MIME) || e.dataTransfer.types.includes("Files")}
                onDrop={(e, world) => {
                  const id = e.dataTransfer.getData(CREATURE_MIME);
                  const cr = id ? creatureById.get(id) : null;
                  if (cr) placeCreature(cr, world);
                  else if (e.dataTransfer.files?.[0]) uploadMap(e.dataTransfer.files[0]);
                }}
              />

              {/* Tool rail */}
              <div className="floating rail" style={{ position: "absolute", top: 12, left: 12 }}>
                <RailBtn icon="➤" label={tr("Select & move")} k="V" active={tool === "select"} onClick={() => setTool("select")} />
                <RailBtn icon="☀" label={tr("Reveal fog — drag a rectangle")} k="R" active={tool === "reveal"} onClick={() => { setTool("reveal"); setSelectedId(null); }} />
                <RailBtn icon="☁" label={tr("Cover with fog — drag a rectangle")} k="C" active={tool === "cover"} onClick={() => { setTool("cover"); setSelectedId(null); }} />
                <div className="rail-sep" />
                <RailBtn icon="↶" label={tr("Undo (Ctrl+Z)")} onClick={undo} />
                <div className="rail-sep" />
                <RailBtn icon="▦" label={tr("Squares on this map")} active={!!grid} onClick={() => (grid ? closeGrid() : editGrid(activeMap))} />
                {aimed && <RailBtn icon="🎯" label={tr("Aim the table screen")} k="T" active={tool === "screen"} onClick={() => { setTool("screen"); setSelectedId(null); }} />}
                <RailBtn icon="⚔" label={combat ? tr("Edit the fight") : tr("Start a fight — turn order")} active={!!combat} onClick={() => setShowCombat(true)} />
              </div>

              {combat && tool === "select" && (
                <TurnStrip
                  isDM
                  round={combat.round}
                  entries={combat.entries}
                  currentId={activeEntry?.id ?? null}
                  tokens={tokens}
                  tokenImage={(t) => (t.creature_id ? creatureById.get(t.creature_id)?.token_image_path ?? null : null)}
                  onPrev={() => nextTurn(-1)}
                  onNext={() => nextTurn(1)}
                  onEdit={() => setShowCombat(true)}
                  onEnd={endCombat}
                  onPick={(e) => e.token_id && setSelectedId(e.token_id)}
                />
              )}

              {/* Contextual options bar */}
              {grid && (
                <GridPanel draft={grid} width={activeMap.width || 1000} cells={gridCells} onCells={setGridCells} onDraft={(d) => setGrid((g) => (g ? { ...g, ...d } : g))} onSave={() => void saveGrid()} onCancel={closeGrid} />
              )}
              {tool === "screen" && (
                <div className="floating hintbar">
                  <span className="small">
                    🎯 {!aimed ? tr("No table screen is on") : aimed.view.mode === "inch" ? tr("Drag the blue frame, or tap where the TV should look") : tr("Drag a box: the TV shows that part")}
                  </span>
                  <button className="btn btn-sm btn-ghost" onClick={() => setTool("select")}>{tr("Done")}{" "}<span className="kbd">Esc</span></button>
                </div>
              )}
              {(tool === "reveal" || tool === "cover") && (
                <div className="floating hintbar">
                  <span className="small">
                    {tool === "reveal" ? tr("☀ Drag to reveal an area") : tr("☁ Drag to cover an area")}
                  </span>
                  <span style={{ width: 1, height: 20, background: "var(--line)" }} />
                  <button className="btn btn-sm" onClick={revealAll}>{tr("Reveal all")}</button>
                  <button className="btn btn-sm" onClick={coverAll}>{tr("Cover all")}</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setTool("select")}>{tr("Done")}{" "}<span className="kbd">Esc</span></button>
                </div>
              )}

              {/* Selected-token inspector */}
              {selected && tool === "select" && (
                <TokenInspector
                  token={selected}
                  top={combat ? 68 : 12}
                  onStatus={(patch) => setTokenStatus(selected, patch)}
                  creature={selected.creature_id ? creatureById.get(selected.creature_id) ?? null : null}
                  seat={seats.find((s) => s.id === selected.owner_seat_id) ?? null}
                  onToggleHidden={() => toggleHidden(selected)}
                  onResize={(d) => resizeToken(selected, d)}
                  onRemove={() => removeToken(selected)}
                  onEdit={(c) => setEditingCreature(c)}
                  onClose={() => setSelectedId(null)}
                />
              )}
            </>
          ) : (
            <CanvasEmpty busy={busy === "map"} onFile={uploadMap} hasMaps={maps.length > 0} onPick={() => { setTab("maps"); setDrawer("left"); }} />
          )}
          {showScreens && (
            <ScreenPanel
              campaignId={campaignId}
              screens={screens}
              hasMap={!!activeMap}
              onAdded={(s) => setScreens((prev) => upsert(prev, s))}
              onRemoved={(id) => { setScreens((prev) => prev.filter((s) => s.id !== id)); setTool("select"); }}
              onUpdate={updateScreen}
              onMode={setScreenMode}
              onAim={() => { setTool("screen"); setSelectedId(null); setShowScreens(false); /* it covers the map */ }}
              onClose={() => setShowScreens(false)}
            />
          )}
          <button className="dm-tab left" onClick={() => setDrawer("left")}>☰ {tr("Library")}</button>
          <button className="dm-tab right" onClick={() => setDrawer("right")}>🎲 {tr("Table & dice")}</button>
        </main>

        {/* --------------------------------------------------- table panel */}
        <aside className={`dm-side right ${drawer === "right" ? "open" : ""}`} style={{ ...side, borderLeft: "1px solid var(--line)", gap: 16 }}>
          <section>
            <p className="label" style={{ marginBottom: 8 }}>{tr("At the table")}</p>
            <TablePresence viewers={viewers} seats={seats} onReset={resetSeat} onInvite={() => setShowInvite(true)} />
          </section>
          <section style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
            <p className="label" style={{ marginBottom: 8 }}>{tr("Dice")}</p>
            <DicePanel
              rolls={rolls}
              me={viewers.find((v) => v.is_dm)?.name}
              secretHint={tr("Secret roll — only you see it")}
              storageKey={`gametable_dice_dm_${campaignId}`}
              onRoll={(f, v, label) => api.dmRoll(campaignId, f, v, label)}
            />
          </section>
        </aside>
      </div>

      {showCombat && activeMap && (
        <CombatSetup
          tokens={tokens}
          seats={seats}
          current={combat}
          onClose={() => setShowCombat(false)}
          onSave={(c) => {
            setShowCombat(false);
            const starting = !combat;
            saveCombat(c);
            if (starting) toast(tr("⚔ Fight on! Players see the order. Press N for the next turn."), { kind: "ok", ms: 5000 });
          }}
        />
      )}
      {editingCreature && (
        <CreatureEditor
          creature={editingCreature}
          onClose={() => setEditingCreature(null)}
          onChange={(u) => {
            setCreatures((prev) => prev.map((c) => (c.id === u.id ? u : c)));
            setTokens((prev) => [...prev]); // redraw with new token art
          }}
          onDelete={deleteCreature}
        />
      )}
      {showBestiary && (
        <BestiaryBrowser campaignId={campaignId} onClose={() => setShowBestiary(false)} onAdded={(c) => setCreatures((prev) => [...prev, c])} />
      )}
      {editingNote && (
        <NotesEditor
          campaignId={campaignId}
          note={editingNote}
          onClose={() => setEditingNote(null)}
          onChange={(u) => setNotes((prev) => prev.map((n) => (n.id === u.id ? u : n)))}
          onDelete={deleteNote}
        />
      )}
      {editingCard && (
        <CardEditor
          key={editingCard.card?.id ?? `new-${editingCard.kind}`}
          card={editingCard.card}
          initialKind={editingCard.kind}
          mode="dm"
          seats={seats}
          onSave={(d, img) => saveCard(editingCard.card, d, img)}
          onDelete={editingCard.card ? () => deleteCard(editingCard.card!) : undefined}
          onDuplicate={editingCard.card ? () => duplicateCard(editingCard.card!) : undefined}
          onClose={() => setEditingCard(null)}
          onRoll={(f, label) => {
            api.dmRoll(campaignId, f, "public", label).catch((err) => toast(friendlyError(err, tr("Couldn't roll.")), { kind: "error" }));
          }}
        />
      )}
      {showKeys && <ShortcutSheet groups={SHORTCUTS} onClose={() => setShowKeys(false)} />}
    </div>
  );
}

// ------------------------------------------------------------- pieces -----

/** The DM's card list in groups: deck, party table, then each character's pack. */
function cardGroups(cards: Card[], seats: Seat[], filter: CardFilter): [string, Card[]][] {
  const out: [string, Card[]][] = [];
  const keep = (c: Card) => filter === "all" || c.location === filter;
  const deck = cards.filter((c) => c.location === "dm" && keep(c));
  const table = cards.filter((c) => c.location === "party" && keep(c));
  if (table.length) out.push([`👥 ${tr("Party table")}`, table]);
  for (const s of seats) {
    const pack = cards.filter((c) => c.location === "seat" && c.holder_seat_id === s.id && keep(c));
    if (pack.length) out.push([`🎒 ${s.name}`, pack]);
  }
  const lost = cards.filter((c) => c.location === "seat" && !seats.some((s) => s.id === c.holder_seat_id) && keep(c));
  if (lost.length) out.push([`🎒 ${tr("Other packs")}`, lost]);
  if (deck.length) out.push([`🔒 ${tr("Your deck")}`, deck]);
  return out;
}

function RailBtn({ icon, label, k, active, onClick }: { icon: string; label: string; k?: string; active?: boolean; onClick: () => void }) {
  return (
    <button className={`rail-btn ${active ? "active" : ""}`} title={k ? `${label} (${k})` : label} aria-label={label} aria-pressed={active} onClick={onClick}>
      {icon}
      {k && <span className="rail-key">{k}</span>}
    </button>
  );
}

function QuickAdd({ placeholder, onAdd }: { placeholder: string; onAdd: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    setName("");
    await onAdd(n);
  };
  return (
    <form onSubmit={submit} style={{ display: "flex", gap: 6 }}>
      <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} style={{ flex: 1, width: 0 }} />
      <button className="btn" disabled={!name.trim()} title={tr("Create")}>＋</button>
    </form>
  );
}

function DropTarget({ label, accept, onFile, big }: { label: string; accept: string; onFile: (f: File) => void; big?: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <label
      className={`dropzone ${over ? "over" : ""}`}
      style={{ display: "grid", placeItems: "center", textAlign: "center", padding: big ? "34px 14px" : "12px", marginBottom: 8, color: "var(--muted)", fontSize: 13 }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        Array.from(e.dataTransfer.files ?? []).forEach(onFile);
      }}
    >
      {big && <span style={{ fontSize: 26, marginBottom: 4 }}>⬆</span>}
      {label}
      <input type="file" accept={accept} multiple style={{ display: "none" }} onChange={(e) => { Array.from(e.target.files ?? []).forEach(onFile); e.target.value = ""; }} />
    </label>
  );
}

function CanvasEmpty({ busy, onFile, hasMaps, onPick }: { busy: boolean; onFile: (f: File) => void; hasMaps: boolean; onPick: () => void }) {
  const [over, setOver] = useState(false);
  return (
    <label
      className={`empty dropzone ${over ? "over" : ""}`}
      style={{ position: "absolute", inset: 24, borderRadius: 18 }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
    >
      <span style={{ fontSize: 40 }}>🗺</span>
      <p className="empty-title">{busy ? tr("Uploading your map…") : tr("Drop a battle map here")}</p>
      <span>{tr("or")}{" "}<span style={{ color: "var(--accent-text)" }}>{tr("click to choose an image")}</span>. {tr("Players see it under fog until you reveal it.")}</span>
      {hasMaps && (
        <button className="btn btn-sm" onClick={(e) => { e.preventDefault(); onPick(); }}>{tr("…or pick one of your maps")}</button>
      )}
      <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </label>
  );
}

function TokenInspector({
  token,
  top,
  onStatus,
  creature,
  seat,
  onToggleHidden,
  onResize,
  onRemove,
  onEdit,
  onClose,
}: {
  token: Token;
  top: number;
  onStatus: (patch: { hp?: number | null; hp_max?: number | null; conditions?: string[] }) => void;
  creature: Creature | null;
  seat: Seat | null;
  onToggleHidden: () => void;
  onResize: (delta: number) => void;
  onRemove: () => void;
  onEdit: (c: Creature) => void;
  onClose: () => void;
}) {
  const hidden = !!token.hidden_from_players;
  return (
    <div className="floating" style={{ position: "absolute", right: 12, top, width: 292, padding: 12, zIndex: 5, maxHeight: `calc(100% - ${top + 64}px)`, overflowY: "auto" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {creature?.token_image_path ? (
           
          <img src={mediaUrl(creature.token_image_path) ?? ""} alt="" className="thumb" style={{ width: 38, height: 38 }} />
        ) : (
          <span className="thumb" style={{ width: 38, height: 38, background: token.color, color: "#fff" }}>{token.label.slice(0, 1)}</span>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="ellipsis" style={{ fontWeight: 650 }}>{token.label || tr("Token")}</div>
          <div className="faint" style={{ fontSize: 11.5 }}>
            {seat ? (seat.claimed ? tr("Played by {0}", seat.claimed_by || tr("a player")) : tr("Player character · unclaimed")) : creature ? { player: tr("Player character"), npc: tr("NPC") }[creature.type] ?? tr("Creature") : tr("No creature")}
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} title={tr("Deselect (Esc)")}>✕</button>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
        <button className={`btn btn-sm ${hidden ? "active" : ""}`} style={{ flex: 1 }} onClick={onToggleHidden} title={tr("Hide / show to players (H)")}>
          {hidden ? tr("🚫 Hidden from players") : tr("👁 Visible to players")} <span className="kbd">H</span>
        </button>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
        <span className="faint small" style={{ marginRight: "auto" }}>{tr("Size")}</span>
        <button className="icon-btn" title={tr("Smaller ([)")} onClick={() => onResize(-0.5)}>−</button>
        <span className="small" style={{ minWidth: 34, textAlign: "center" }}>{token.size}×</span>
        <button className="icon-btn" title={tr("Bigger (])")} onClick={() => onResize(0.5)}>+</button>
        <span style={{ width: 1, height: 20, background: "var(--line)", margin: "0 4px" }} />
        {creature && (
          <button className="btn btn-sm" onClick={() => onEdit(creature)} title={tr("Edit creature (E)")}>{tr("Edit")}</button>
        )}
        <button className="btn btn-sm btn-danger" onClick={onRemove} title={tr("Remove from map (Del) — undoable")}>{tr("Remove")}</button>
      </div>
      <div style={{ borderTop: "1px solid var(--line)", marginTop: 10, paddingTop: 10 }}>
        <StatusEditor key={token.id} hp={token.hp} hpMax={token.hp_max} conditions={token.conditions ?? []} onChange={onStatus} />
        <p className="faint" style={{ fontSize: 11, margin: "6px 0 0" }}>
          {token.owner_seat_id ? tr("The party sees this health bar.") : tr("Only you see this health; everyone sees conditions.")}
        </p>
      </div>
    </div>
  );
}

function TablePresence({ viewers, seats, onReset, onInvite }: { viewers: Viewer[]; seats: Seat[]; onReset: (s: Seat) => void; onInvite: () => void }) {
  const dm = viewers.find((v) => v.is_dm);
  const online = new Map(viewers.filter((v) => v.seat_id).map((v) => [v.seat_id as string, v]));
  const watchers = viewers.filter((v) => !v.is_dm && !v.seat_id);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {dm && (
        <div className="row" style={{ cursor: "default" }}>
          <span className="dot" style={{ background: "var(--dm)" }} />
          <span className="ellipsis" style={{ flex: 1 }}>{dm.name}</span>
          <span className="badge badge-dm">{tr("DM · you")}</span>
        </div>
      )}
      {seats.map((s) => {
        const v = online.get(s.id);
        return (
          <div key={s.id} className="row" style={{ cursor: "default" }}>
            <span className="dot" style={{ background: s.color, opacity: v ? 1 : 0.45 }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="ellipsis" style={{ display: "block" }}>{s.name}</span>
              <span className="faint" style={{ fontSize: 11.5 }}>
                {s.claimed ? `${s.claimed_by || tr("Taken")} · ${v ? tr("online") : tr("away")}` : tr("Free to pick")}
              </span>
            </span>
            {s.claimed && (
              <span className="row-actions">
                <button className="btn btn-sm btn-ghost" onClick={() => onReset(s)} title={tr("Free this character so someone else can pick it")}>{tr("Free")}</button>
              </span>
            )}
          </div>
        );
      })}
      {watchers.length > 0 && (
        <div className="faint small" style={{ padding: "4px 8px" }}>
          {tr("Watching:")}{" "}{watchers.map((w) => w.name).join(", ")}
        </div>
      )}
      {viewers.filter((v) => !v.is_dm).length === 0 && (
        <button className="btn btn-sm btn-ghost" style={{ justifyContent: "flex-start", marginTop: 2 }} onClick={onInvite}>
          {tr("No players yet — invite them →")}
        </button>
      )}
    </div>
  );
}

const topbar: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "0 12px",
  borderBottom: "1px solid var(--line)",
  background: "var(--surface)",
  minWidth: 0,
};
const side: React.CSSProperties = { background: "var(--surface)", padding: 12, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden" };
