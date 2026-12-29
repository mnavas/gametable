"use client";

import { useEffect, useRef, useState } from "react";
import { mediaUrl } from "../lib/api";
import { conditionGlyph, hpColor } from "../lib/conditions";
import type { FogShape, GameMap, Token } from "../lib/types";
import { tr } from "../lib/i18n";
import { isTyping } from "./ui";

/** A ping on the map: rings that spread out and fade, with the pinger's name. */
export interface Ping {
  id: number;
  x: number;
  y: number;
  color: string;
  name: string;
  at: number;
}

const PING_MS = 2200;
const LONG_PRESS_MS = 550;

interface Camera {
  panX: number;
  panY: number;
  scale: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** "screen" aims the TV, "grid" lines the squares up with the picture. */
export type CanvasTool = "select" | "reveal" | "cover" | "screen" | "grid";

/** The canvas as a TV: nobody touches it, the DM says where it looks. */
export interface TvView {
  mode: "fit" | "area" | "inch";
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  /** CSS pixels in one inch of this screen's glass; null when its size isn't known. */
  ppi: number | null;
  grid: boolean;
  /** Pixels at the top taken by the turn order. */
  top: number;
  onRect: (r: Rect) => void;
}

interface Props {
  map: GameMap | null;
  tokens: Token[];
  isDM: boolean;
  /** DM only: "reveal"/"cover" make a drag draw a fog rectangle instead of panning. */
  tool?: CanvasTool;
  selectedId?: string | null;
  /** Tokens to ring as "yours" (player view). */
  isOwn?: (t: Token) => boolean;
  tokenImage?: (t: Token) => string | null;
  canMoveToken?: (t: Token) => boolean;
  onTokenMove?: (id: string, x: number, y: number) => void;
  onTokenClick?: (t: Token) => void;
  onBackgroundClick?: () => void;
  onFogRect?: (op: "reveal" | "hide", x: number, y: number, w: number, h: number) => void;
  /** Something was dropped on the canvas; `world` is the map position under the cursor. */
  onDrop?: (e: React.DragEvent, world: { x: number; y: number }) => void;
  /** Return true to accept a drag (shows the drop highlight). */
  acceptDrag?: (e: React.DragEvent) => boolean;
  /** Combat: whose turn it is. Gets a gold halo. */
  activeTokenId?: string | null;
  pings?: Ping[];
  /** Alt+click, or a long press. `lead` = Shift held too (the DM's "look here"). */
  onPing?: (x: number, y: number, lead: boolean) => void;
  /** Change `n` to centre the camera on (x, y). */
  focus?: { x: number; y: number; n: number } | null;
  tv?: TvView;
  /** What each TV shows, drawn on the DM's map. */
  frames?: { id: string; name: string; rect: Rect }[];
  /** The "screen" tool moves a frame of fixed size (true) or draws a new area (false). */
  aimMoves?: boolean;
  onAim?: (x: number, y: number, done: boolean) => void;
  /** A box drawn with the "screen" or "grid" tool. */
  onBox?: (tool: CanvasTool, box: Rect) => void;
  /** "grid" tool: squares per side of the box being drawn. */
  gridCells?: number;
  /** Filled with a function that says which map point is in the middle of the view. */
  centerRef?: React.MutableRefObject<(() => { x: number; y: number }) | null>;
}

const DRAG_THRESHOLD = 4;
const MIN_SCALE = 0.08;
const MAX_SCALE = 5;

export default function TableCanvas({
  map,
  tokens,
  isDM,
  tool = "select",
  selectedId = null,
  isOwn,
  tokenImage,
  canMoveToken,
  onTokenMove,
  onTokenClick,
  onBackgroundClick,
  onFogRect,
  onDrop,
  acceptDrag,
  activeTokenId = null,
  pings = [],
  onPing,
  focus = null,
  tv,
  frames = [],
  aimMoves = false,
  onAim,
  onBox,
  gridCells = 5,
  centerRef,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fogCanvas = useRef<HTMLCanvasElement | null>(null);
  const camRef = useRef<Camera>({ panX: 40, panY: 40, scale: 0.6 });
  const mapImgRef = useRef<HTMLImageElement | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [zoomPct, setZoomPct] = useState(60);
  const [dragOver, setDragOver] = useState(false);
  const imgCache = useRef<Map<string, HTMLImageElement>>(new Map());
  const hoverRef = useRef<string | null>(null);
  const fittedFor = useRef<string | null>(null);
  /** Player view: has the player panned/zoomed since the last fit? Then don't re-fit on reveals. */
  const userMoved = useRef(false);
  const lastBoxKey = useRef<string>("null");

  // Latest props for event handlers / draw (avoid stale closures).
  const P = useRef({ map, tokens, isDM, tool, selectedId, isOwn, tokenImage, canMoveToken, activeTokenId, pings, tv, frames, aimMoves, gridCells });
  P.current = { map, tokens, isDM, tool, selectedId, isOwn, tokenImage, canMoveToken, activeTokenId, pings, tv, frames, aimMoves, gridCells };
  const pressTimer = useRef<number | null>(null);

  const drag = useRef<null | {
    mode: "pan" | "token" | "fog" | "aim";
    startSX: number;
    startSY: number;
    moved: boolean;
    token?: Token;
    grabDX?: number;
    grabDY?: number;
    fogCur?: { x: number; y: number };
    alt?: boolean;
    pinged?: boolean;
  }>(null);
  /** Fingers on the canvas; two of them zoom and pan. */
  const fingers = useRef<Map<number, { sx: number; sy: number }>>(new Map());
  const pinch = useRef<{ dist: number; sx: number; sy: number } | null>(null);
  const boxTool = () => P.current.isDM && P.current.tool !== "select" && !(P.current.tool === "screen" && P.current.aimMoves);

  // --- Camera ---------------------------------------------------------------
  const cssSize = () => {
    const c = canvasRef.current;
    return { w: c?.clientWidth ?? 0, h: c?.clientHeight ?? 0 };
  };

  function mapSize() {
    const m = P.current.map;
    const img = mapImgRef.current;
    return { w: m?.width || img?.naturalWidth || 0, h: m?.height || img?.naturalHeight || 0 };
  }

  /** Bounding box of everything revealed, clipped to the map. null when nothing is. */
  function revealedBox(): { x: number; y: number; w: number; h: number } | null {
    const ms = mapSize();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of P.current.map?.fog?.revealed ?? []) {
      const ax = Math.max(0, r.x), ay = Math.max(0, r.y);
      const bx = Math.min(ms.w, r.x + r.w), by = Math.min(ms.h, r.y + r.h);
      if (bx <= ax || by <= ay) continue;
      x0 = Math.min(x0, ax); y0 = Math.min(y0, ay); x1 = Math.max(x1, bx); y1 = Math.max(y1, by);
    }
    return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }

  /**
   * Fit the map in view. Players only ever get the revealed part framed, so the
   * camera never gives away how big the hidden map is. Returns false if there's
   * nothing to fit yet.
   */
  function fit(): boolean {
    const { w, h } = cssSize();
    const ms = mapSize();
    if (!w || !h || !ms.w || !ms.h) return false;
    const pad = 48;
    let box = { x: 0, y: 0, w: ms.w, h: ms.h };
    let maxScale = MAX_SCALE;
    if (!P.current.isDM) {
      const r = revealedBox();
      // Nothing revealed yet: frame an arbitrary map-sized patch of fog.
      box = r ?? { x: 0, y: 0, w: w, h: h };
      maxScale = 1.5; // a single small room shouldn't fill the screen with giant pixels
    }
    const scale = Math.max(MIN_SCALE, Math.min(maxScale, Math.min((w - pad * 2) / box.w, (h - pad * 2) / box.h)));
    camRef.current = { scale, panX: (w - box.w * scale) / 2 - box.x * scale, panY: (h - box.h * scale) / 2 - box.y * scale };
    userMoved.current = false;
    lastBoxKey.current = JSON.stringify(revealedBox());
    setZoomPct(Math.round(scale * 100));
    draw();
    return true;
  }

  // The TV's camera. It glides to where the DM points it, and reports what it shows.
  const glide = useRef(0);
  function aimTv(jump = false) {
    const t = P.current.tv;
    const { w: W, h: H } = cssSize();
    const ms = mapSize();
    const m = P.current.map;
    if (!t || !m || !W || !H || !ms.w || !ms.h) return;
    let scale: number;
    let top = t.top;
    const seen = revealedBox();
    let mid = seen ? { x: seen.x + seen.w / 2, y: seen.y + seen.h / 2 } : { x: ms.w / 2, y: ms.h / 2 };
    if (t.mode === "inch" && t.ppi) {
      scale = t.ppi / (m.grid_size || 70);
      top = 0; // miniatures stand on the glass: the turn order must not push the map
      if (t.x != null && t.y != null) mid = { x: t.x, y: t.y };
    } else {
      let box = seen ?? { x: 0, y: 0, w: ms.w, h: ms.h };
      if (t.mode === "area" && t.x != null && t.y != null && t.w && t.h) {
        box = { x: t.x - t.w / 2, y: t.y - t.h / 2, w: t.w, h: t.h };
        mid = { x: t.x, y: t.y };
      }
      const pad = t.mode === "area" ? 1 : 0.94;
      scale = Math.min((W * pad) / box.w, ((H - top) * pad) / box.h);
      if (t.mode !== "area") scale = Math.min(scale, Math.min(W, H) / 6 / (m.grid_size || 70)); // one small room isn't blown up
    }
    const c = camRef.current;
    const to = { scale, panX: W / 2 - mid.x * scale, panY: top + (H - top) / 2 - mid.y * scale };
    const from = { ...c, mx: (W / 2 - c.panX) / c.scale, my: (H / 2 - c.panY) / c.scale };
    const end = { mx: (W / 2 - to.panX) / scale, my: (H / 2 - to.panY) / scale };
    cancelAnimationFrame(glide.current);
    const t0 = performance.now();
    const ms_ = jump || fittedFor.current !== m.id ? 0 : 650;
    fittedFor.current = m.id;
    const stepTo = () => {
      const k = ms_ ? Math.min(1, (performance.now() - t0) / ms_) : 1;
      const e = 1 - (1 - k) ** 3;
      const s = Math.exp(Math.log(from.scale) * (1 - e) + Math.log(scale) * e);
      const mx = from.mx + (end.mx - from.mx) * e;
      const my = from.my + (end.my - from.my) * e;
      camRef.current = { scale: s, panX: W / 2 - mx * s, panY: H / 2 - my * s };
      draw();
      if (k < 1) glide.current = requestAnimationFrame(stepTo);
      else t.onRect({ x: -to.panX / scale, y: -to.panY / scale, w: W / scale, h: H / scale });
    };
    stepTo();
  }
  useEffect(() => {
    if (tv && mapImgRef.current) aimTv();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tv?.mode, tv?.x, tv?.y, tv?.w, tv?.h, tv?.ppi, tv?.top, map?.grid_size, map?.fog]);
  useEffect(() => () => cancelAnimationFrame(glide.current), []);

  /** Fit once per map (when it first loads), then leave the camera to the user. */
  function fitIfNew() {
    if (P.current.tv) {
      if (mapImgRef.current) aimTv(true);
      else draw();
      return;
    }
    const id = P.current.map?.id ?? null;
    if (id && mapImgRef.current && fittedFor.current !== id && fit()) fittedFor.current = id;
    else draw();
  }

  function zoomAt(sx: number, sy: number, factor: number) {
    const c = camRef.current;
    const before = toWorld(sx, sy);
    c.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, c.scale * factor));
    userMoved.current = true;
    c.panX = sx - before.x * c.scale;
    c.panY = sy - before.y * c.scale;
    setZoomPct(Math.round(c.scale * 100));
    draw();
  }
  const zoomCenter = (factor: number) => {
    const { w, h } = cssSize();
    zoomAt(w / 2, h / 2, factor);
  };

  // --- Image loading --------------------------------------------------------
  useEffect(() => {
    if (!map) {
      mapImgRef.current = null;
      draw();
      return;
    }
    const url = mediaUrl(map.image_path);
    if (!url) return;
    setMapLoading(true);
    const img = new Image();
    img.onload = () => {
      mapImgRef.current = img;
      setMapLoading(false);
      fitIfNew();
    };
    img.onerror = () => setMapLoading(false);
    img.src = url;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map?.id, map?.image_path]);

  // Images load without crossOrigin on purpose: the canvas never reads pixels back, and a
  // CORS-mode request fails when the browser already cached the same picture from a plain
  // <img> (e.g. the character picker) — tokens then lost their art on phones.
  function loadToken(url: string): HTMLImageElement {
    const cache = imgCache.current;
    let img = cache.get(url);
    if (!img) {
      img = new Image();
      img.onload = () => draw();
      img.src = url;
      cache.set(url, img);
    }
    return img;
  }

  if (centerRef)
    centerRef.current = () => {
      const { w, h } = cssSize();
      return toWorld(w / 2, h / 2);
    };

  // --- Coordinate helpers ---------------------------------------------------
  const toWorld = (sx: number, sy: number) => {
    const c = camRef.current;
    return { x: (sx - c.panX) / c.scale, y: (sy - c.panY) / c.scale };
  };

  function tokenRadius(t: Token): number {
    const cell = P.current.map?.grid_size || 70;
    return (Math.max(0.25, t.size) * cell) / 2;
  }

  function hitToken(sx: number, sy: number): Token | undefined {
    const w = toWorld(sx, sy);
    const sorted = [...P.current.tokens].sort((a, b) => b.z_index - a.z_index);
    return sorted.find((t) => {
      const r = tokenRadius(t);
      return (w.x - t.x) ** 2 + (w.y - t.y) ** 2 <= r * r;
    });
  }

  function snap(t: Token, x: number, y: number): { x: number; y: number } {
    return snapToGrid(P.current.map, t.size, x, y);
  }

  // --- Drawing --------------------------------------------------------------
  function draw() {
    const canvas = canvasRef.current;
    // Hidden (e.g. the Dice tab on a phone): nothing to draw, and a 0×0 canvas can't be composited.
    if (!canvas || !canvas.width || !canvas.height) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { map, tokens, isDM, selectedId, isOwn, tokenImage, activeTokenId, pings } = P.current;
    const dpr = window.devicePixelRatio || 1;
    const c = camRef.current;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0d0d12";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.setTransform(c.scale * dpr, 0, 0, c.scale * dpr, c.panX * dpr, c.panY * dpr);
    const img = mapImgRef.current;
    const { w: mapW, h: mapH } = mapSize();
    if (img) {
      ctx.shadowColor = "rgba(0,0,0,.55)";
      ctx.shadowBlur = 24;
      ctx.drawImage(img, 0, 0, mapW || img.naturalWidth, mapH || img.naturalHeight);
      ctx.shadowBlur = 0;
    }

    // Grid
    if (map && map.grid_type === "square" && map.grid_size > 0 && mapW && mapH && (P.current.tv?.grid ?? true)) {
      ctx.strokeStyle = map.grid_color || "#000000";
      ctx.globalAlpha = P.current.tool === "grid" ? 0.8 : P.current.tv ? 0.4 : 0.25;
      ctx.lineWidth = (P.current.tv ? 1.5 : 1) / c.scale;
      ctx.beginPath();
      const first = (off: number) => ((off % map.grid_size) + map.grid_size) % map.grid_size;
      for (let x = first(map.grid_offset_x); x <= mapW; x += map.grid_size) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, mapH);
      }
      for (let y = first(map.grid_offset_y); y <= mapH; y += map.grid_size) {
        ctx.moveTo(0, y);
        ctx.lineTo(mapW, y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Tokens
    const sorted = [...tokens].sort((a, b) => a.z_index - b.z_index);
    for (const t of sorted) {
      const r = tokenRadius(t);
      const hidden = isDM && t.hidden_from_players;
      if (t.id === activeTokenId) {
        // Whose turn: a soft gold halo that breathes.
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 380);
        const g = ctx.createRadialGradient(t.x, t.y, r * 0.9, t.x, t.y, r * 1.75);
        g.addColorStop(0, `rgba(251,191,36,${0.55 + 0.25 * pulse})`);
        g.addColorStop(1, "rgba(251,191,36,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(t.x, t.y, r * 1.75, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.save();
      if (hidden) ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.shadowColor = "rgba(0,0,0,.6)";
      ctx.shadowBlur = 8 / c.scale;
      ctx.fillStyle = t.color;
      ctx.fill();
      ctx.shadowBlur = 0;

      const imgPath = tokenImage?.(t) ?? null;
      const imgUrl = imgPath ? mediaUrl(imgPath) : null;
      const ti = imgUrl ? loadToken(imgUrl) : null;
      if (ti && ti.complete && ti.naturalWidth) {
        ctx.clip();
        ctx.drawImage(ti, t.x - r, t.y - r, r * 2, r * 2);
      } else if (t.label) {
        ctx.fillStyle = "#fff";
        ctx.font = `600 ${r * 0.8}px system-ui`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(t.label.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2), t.x, t.y + r * 0.04);
      }
      ctx.restore();

      // Border: accent when selected, green ring for "yours", dashed when hidden.
      const selected = t.id === selectedId;
      const own = !!isOwn?.(t);
      ctx.beginPath();
      ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
      ctx.lineWidth = (selected || own ? 3.5 : 2.5) / c.scale;
      const active = t.id === activeTokenId;
      ctx.strokeStyle = selected ? "#6366f1" : active ? "#fbbf24" : own ? "#6ee7a8" : t.border_color || (hidden ? "#d0d0dc" : "rgba(0,0,0,.85)");
      ctx.setLineDash(hidden ? [7 / c.scale, 5 / c.scale] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      if (selected) {
        ctx.beginPath();
        ctx.arc(t.x, t.y, r + 5 / c.scale, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(99,102,241,.45)";
        ctx.lineWidth = 4 / c.scale;
        ctx.stroke();
      }
      if (hidden) {
        // Small "hidden" badge, top-right.
        const br = Math.max(7 / c.scale, r * 0.28);
        const bx = t.x + r * 0.72;
        const by = t.y - r * 0.72;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = "#22222d";
        ctx.fill();
        ctx.strokeStyle = "#d0d0dc";
        ctx.lineWidth = 1.5 / c.scale;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(bx - br * 0.55, by + br * 0.55);
        ctx.lineTo(bx + br * 0.55, by - br * 0.55);
        ctx.stroke();
      }

      // Health bar under the token (players only get one for the party's tokens).
      if (t.hp != null && t.hp_max) {
        const bw = r * 1.6;
        const bh = Math.max(4 / c.scale, r * 0.14);
        const bx = t.x - bw / 2;
        const by = t.y + r + 3 / c.scale;
        const f = Math.max(0, Math.min(1, t.hp / t.hp_max));
        ctx.fillStyle = "rgba(10,10,16,.85)";
        roundRect(ctx, bx - 1 / c.scale, by - 1 / c.scale, bw + 2 / c.scale, bh + 2 / c.scale, bh / 2);
        ctx.fill();
        if (f > 0) {
          ctx.fillStyle = hpColor(t.hp, t.hp_max);
          roundRect(ctx, bx, by, Math.max(bh, bw * f), bh, bh / 2);
          ctx.fill();
        }
      }

      // Conditions: little glyph bubbles along the top-left.
      const conds = t.conditions ?? [];
      if (conds.length) {
        const cr = Math.max(8 / c.scale, r * 0.3);
        const shown = conds.slice(0, 4);
        shown.forEach((name, i) => {
          const a = Math.PI * (1.25 - i * 0.26);
          const cx = t.x + Math.cos(a) * r * 0.95;
          const cy = t.y - Math.sin(a) * r * 0.95;
          ctx.beginPath();
          ctx.arc(cx, cy, cr, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(20,20,28,.92)";
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,.35)";
          ctx.lineWidth = 1 / c.scale;
          ctx.stroke();
          ctx.font = `${cr * 1.15}px system-ui, "Apple Color Emoji", "Noto Color Emoji"`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#fff";
          const more = i === 3 && conds.length > 4;
          ctx.fillText(more ? `+${conds.length - 3}` : conditionGlyph(name), cx, cy + cr * 0.06);
        });
      }
    }

    // Fog, composited from its own layer so revealed holes never erase the map.
    drawFog(ctx, mapW, mapH, dpr);

    // What each TV shows.
    for (const f of P.current.frames) {
      const x = f.rect.x * c.scale + c.panX, y = f.rect.y * c.scale + c.panY;
      const w = f.rect.w * c.scale, h = f.rect.h * c.scale;
      const on = P.current.tool === "screen";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.strokeStyle = on ? "#38bdf8" : "rgba(56,189,248,.6)";
      ctx.lineWidth = on ? 3 : 1.5;
      ctx.setLineDash(on ? [] : [8, 6]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
      const text = `📺 ${f.name}`;
      ctx.font = "600 12px system-ui, \"Noto Color Emoji\"";
      const tw = ctx.measureText(text).width;
      const lx = Math.max(6, x), ly = Math.max(6, y - 24);
      ctx.fillStyle = on ? "#0c4a6e" : "rgba(12,74,110,.75)";
      roundRect(ctx, lx, ly, tw + 16, 21, 6);
      ctx.fill();
      ctx.fillStyle = "#e0f2fe";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(text, lx + 8, ly + 11);
    }

    // Name label for the hovered / selected token (drawn above fog for the DM).
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const labelFor = tokens.find((t) => t.id === (drag.current?.token?.id ?? hoverRef.current ?? selectedId));
    if (labelFor && labelFor.label) {
      const r = tokenRadius(labelFor) * c.scale;
      const sx = labelFor.x * c.scale + c.panX;
      const sy = labelFor.y * c.scale + c.panY + r + (labelFor.hp != null && labelFor.hp_max ? 14 : 8);
      ctx.font = "600 12px system-ui";
      const text = labelFor.label + (isDM && labelFor.hidden_from_players ? `  · ${tr("hidden")}` : "");
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = "rgba(18,18,24,.9)";
      roundRect(ctx, sx - tw / 2 - 8, sy, tw + 16, 22, 11);
      ctx.fill();
      ctx.fillStyle = "#ececf2";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, sx, sy + 11);
    }

    // Pings, in screen space so they read the same at any zoom.
    const now = performance.now();
    for (const p of pings) {
      const age = (now - p.at) / PING_MS;
      if (age < 0 || age >= 1) continue;
      const px = p.x * c.scale + c.panX;
      const py = p.y * c.scale + c.panY;
      for (let k = 0; k < 3; k++) {
        const a = age * 1.6 - k * 0.22;
        if (a <= 0 || a >= 1) continue;
        ctx.beginPath();
        ctx.arc(px, py, 8 + a * 46, 0, Math.PI * 2);
        ctx.strokeStyle = withAlpha(p.color, (1 - a) * 0.95);
        ctx.lineWidth = 3.5 * (1 - a) + 1;
        ctx.stroke();
      }
      ctx.globalAlpha = Math.min(1, (1 - age) * 2.2);
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
      if (p.name) {
        ctx.font = "650 12px system-ui";
        const tw = ctx.measureText(p.name).width;
        ctx.fillStyle = "rgba(18,18,24,.88)";
        roundRect(ctx, px - tw / 2 - 8, py - 40, tw + 16, 21, 10.5);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(p.name, px, py - 29.5);
      }
      ctx.globalAlpha = 1;
    }
  }

  // Keep animating while a ping is fading or someone's turn is glowing.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const now = performance.now();
      const live = P.current.pings.some((p) => now - p.at < PING_MS);
      const glowing = !!P.current.activeTokenId && P.current.tokens.some((t) => t.id === P.current.activeTokenId);
      draw();
      if (live || glowing) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pings, activeTokenId, tokens]);

  // "Look here": centre on a point, keeping the zoom (but never so far out you can't see it).
  useEffect(() => {
    if (!focus) return;
    const { w, h } = cssSize();
    const cam = camRef.current;
    cam.scale = Math.max(cam.scale, 0.6);
    cam.panX = w / 2 - focus.x * cam.scale;
    cam.panY = h / 2 - focus.y * cam.scale;
    userMoved.current = true;
    setZoomPct(Math.round(cam.scale * 100));
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);

  function drawFog(ctx: CanvasRenderingContext2D, mapW: number, mapH: number, dpr: number) {
    const { map, isDM } = P.current;
    const canvas = canvasRef.current!;
    if (!map || !mapW || !mapH) return;
    const revealed: FogShape[] = map.fog?.revealed ?? [];
    const c = camRef.current;

    let layer = fogCanvas.current;
    if (!layer) layer = fogCanvas.current = document.createElement("canvas");
    if (layer.width !== canvas.width || layer.height !== canvas.height) {
      layer.width = canvas.width;
      layer.height = canvas.height;
    }
    const f = layer.getContext("2d")!;
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.clearRect(0, 0, layer.width, layer.height);
    f.setTransform(c.scale * dpr, 0, 0, c.scale * dpr, c.panX * dpr, c.panY * dpr);
    f.globalCompositeOperation = "source-over";
    f.fillStyle = isDM ? "rgba(8,8,14,0.55)" : "rgb(8,8,12)";
    // Players: fog runs past the map's edges too, so its outline (= its size) never shows.
    if (isDM) f.fillRect(0, 0, mapW, mapH);
    else f.fillRect(-1e5, -1e5, 2e5 + mapW, 2e5 + mapH);
    f.globalCompositeOperation = "destination-out";
    f.fillStyle = "#000";
    for (const s of revealed) {
      if (s.type === "rect") f.fillRect(s.x, s.y, s.w, s.h);
    }
    f.globalCompositeOperation = "source-over";

    // In-progress fog rectangle.
    const d = drag.current;
    if (d?.mode === "fog" && d.fogCur) {
      const w0 = toWorld(d.startSX, d.startSY);
      const x = Math.min(w0.x, d.fogCur.x);
      const y = Math.min(w0.y, d.fogCur.y);
      const w = Math.abs(d.fogCur.x - w0.x);
      const h = Math.abs(d.fogCur.y - w0.y);
      const { tool, gridCells } = P.current;
      const reveal = tool === "reveal";
      if (tool === "screen" || tool === "grid") {
        f.strokeStyle = "#38bdf8";
        f.lineWidth = 2 / c.scale;
        f.beginPath();
        f.rect(x, y, w, h);
        for (let i = 1; tool === "grid" && i < gridCells; i++) {
          f.moveTo(x + (w * i) / gridCells, y);
          f.lineTo(x + (w * i) / gridCells, y + h);
          f.moveTo(x, y + (h * i) / gridCells);
          f.lineTo(x + w, y + (h * i) / gridCells);
        }
        f.stroke();
      } else if (reveal) {
        f.globalCompositeOperation = "destination-out";
        f.fillStyle = "rgba(0,0,0,.6)";
        f.fillRect(x, y, w, h);
        f.globalCompositeOperation = "source-over";
      } else {
        f.fillStyle = "rgba(8,8,14,.6)";
        f.fillRect(x, y, w, h);
      }
      if (tool === "reveal" || tool === "cover") {
        f.strokeStyle = reveal ? "#6ee7a8" : "#f0c060";
        f.lineWidth = 2 / c.scale;
        f.setLineDash([6 / c.scale, 4 / c.scale]);
        f.strokeRect(x, y, w, h);
        f.setLineDash([]);
      }
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (layer.width && layer.height) ctx.drawImage(layer, 0, 0);
  }

  // Redraw when inputs change.
  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokens, map, isDM, tool, selectedId, frames]);

  // Resize to container (HiDPI aware).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const resize = () => {
      if (!parent) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(parent.clientWidth * dpr);
      canvas.height = Math.round(parent.clientHeight * dpr);
      fitIfNew();
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (parent) ro.observe(parent);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Player view: when the DM reveals more, re-frame — unless the player has moved the camera.
  useEffect(() => {
    if (isDM || tv || !map || fittedFor.current !== map.id) return;
    const key = JSON.stringify(revealedBox());
    if (key !== lastBoxKey.current && !userMoved.current) fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map?.fog, isDM]);

  // Zoom keys: + / - / 0 (fit).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (P.current.tv || isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") zoomCenter(1.2);
      else if (e.key === "-" || e.key === "_") zoomCenter(1 / 1.2);
      else if (e.key === "0") void fit();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Pointer / wheel handlers --------------------------------------------
  const localCoords = (e: { clientX: number; clientY: number }) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  };

  function setCursor(c: string) {
    if (canvasRef.current && canvasRef.current.style.cursor !== c) canvasRef.current.style.cursor = c;
  }

  function onPointerDown(e: React.PointerEvent) {
    if (tv) return;
    if (e.button !== 0 && e.button !== 1) return;
    canvasRef.current?.setPointerCapture(e.pointerId);
    const { sx, sy } = localCoords(e);
    if (e.pointerType === "touch") {
      fingers.current.set(e.pointerId, { sx, sy });
      if (fingers.current.size === 2) {
        const [a, b] = [...fingers.current.values()];
        pinch.current = { dist: Math.hypot(a.sx - b.sx, a.sy - b.sy), sx: (a.sx + b.sx) / 2, sy: (a.sy + b.sy) / 2 };
        drag.current = null; // whatever the first finger had started
        clearPress();
        draw();
      }
      if (pinch.current) return;
    }
    const hit = hitToken(sx, sy);
    const fogTool = boxTool() && e.button === 0;
    if (P.current.isDM && P.current.tool === "screen" && P.current.aimMoves && e.button === 0) {
      // Grab the frame where you touch it, or bring its middle here.
      const w = toWorld(sx, sy);
      const r = P.current.frames[0]?.rect;
      const inside = r && w.x > r.x && w.x < r.x + r.w && w.y > r.y && w.y < r.y + r.h;
      drag.current = { mode: "aim", startSX: sx, startSY: sy, moved: false,
        grabDX: inside ? w.x - (r.x + r.w / 2) : 0, grabDY: inside ? w.y - (r.y + r.h / 2) : 0 };
      if (!inside) onAim?.(w.x, w.y, false);
      return;
    }
    clearPress();
    if (onPing && !fogTool && e.button === 0) {
      // Long press (phones, or anyone): ping where the finger is.
      const shift = e.shiftKey;
      pressTimer.current = window.setTimeout(() => {
        const d = drag.current;
        if (!d || d.moved) return;
        d.pinged = true;
        const w = toWorld(sx, sy);
        onPing(w.x, w.y, shift);
        setCursor("default");
      }, LONG_PRESS_MS);
    }

    if (fogTool) {
      drag.current = { mode: "fog", startSX: sx, startSY: sy, moved: false };
    } else if (e.button === 0 && hit && P.current.canMoveToken?.(hit)) {
      const w = toWorld(sx, sy);
      drag.current = { mode: "token", startSX: sx, startSY: sy, moved: false, token: { ...hit }, grabDX: w.x - hit.x, grabDY: w.y - hit.y };
      setCursor("grabbing");
    } else if (e.button === 0 && hit) {
      drag.current = { mode: "token", startSX: sx, startSY: sy, moved: false, token: hit }; // click-only
    } else {
      drag.current = { mode: "pan", startSX: sx, startSY: sy, moved: false };
      setCursor("grabbing");
    }
    drag.current.alt = e.altKey;
  }

  function clearPress() {
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
  }

  function liftFinger(id: number) {
    fingers.current.delete(id);
    // The finger left behind after a pinch must not start dragging: it ends when all are up.
    if (fingers.current.size === 0) pinch.current = null;
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    const { sx, sy } = localCoords(e);
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { sx, sy });
    if (pinch.current) {
      const [a, b] = [...fingers.current.values()];
      if (!a || !b) return;
      const now = { dist: Math.hypot(a.sx - b.sx, a.sy - b.sy), sx: (a.sx + b.sx) / 2, sy: (a.sy + b.sy) / 2 };
      const was = pinch.current;
      pinch.current = now;
      camRef.current.panX += now.sx - was.sx;
      camRef.current.panY += now.sy - was.sy;
      zoomAt(now.sx, now.sy, now.dist / (was.dist || 1));
      return;
    }
    if (!d) {
      // Hover feedback.
      const hit = hitToken(sx, sy);
      const id = hit?.id ?? null;
      if (id !== hoverRef.current) {
        hoverRef.current = id;
        draw();
      }
      if (P.current.isDM && P.current.tool !== "select") setCursor("crosshair");
      else setCursor(hit ? (P.current.canMoveToken?.(hit) ? "grab" : "pointer") : "default");
      return;
    }
    if (d.pinged) return;
    if (Math.abs(sx - d.startSX) > DRAG_THRESHOLD || Math.abs(sy - d.startSY) > DRAG_THRESHOLD) {
      d.moved = true;
      clearPress();
    }

    if (d.mode === "pan") {
      const c = camRef.current;
      userMoved.current = true;
      c.panX += sx - d.startSX;
      c.panY += sy - d.startSY;
      d.startSX = sx;
      d.startSY = sy;
      draw();
    } else if (d.mode === "token" && d.token && d.grabDX !== undefined && d.moved) {
      const w = toWorld(sx, sy);
      let x = w.x - d.grabDX;
      let y = w.y - (d.grabDY ?? 0);
      if (!e.altKey) ({ x, y } = snap(d.token, x, y));
      d.token.x = x;
      d.token.y = y;
      // Draw the dragged copy in place of the original.
      const orig = P.current.tokens;
      P.current = { ...P.current, tokens: orig.map((t) => (t.id === d.token!.id ? d.token! : t)) };
      draw();
      P.current = { ...P.current, tokens: orig };
    } else if (d.mode === "fog") {
      d.fogCur = toWorld(sx, sy);
      draw();
    } else if (d.mode === "aim") {
      const w = toWorld(sx, sy);
      onAim?.(w.x - (d.grabDX ?? 0), w.y - (d.grabDY ?? 0), false);
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    clearPress();
    liftFinger(e.pointerId);
    if (!d) return;
    const { sx, sy } = localCoords(e);
    if (d.mode === "aim") {
      const w = toWorld(sx, sy);
      onAim?.(w.x - (d.grabDX ?? 0), w.y - (d.grabDY ?? 0), true);
      return;
    }
    if (d.pinged) {
      draw();
      return;
    }
    if (d.alt && !d.moved && onPing && d.mode !== "fog") {
      // Alt+click pings; Alt+drag still moves a token without snapping.
      const w = toWorld(sx, sy);
      onPing(w.x, w.y, e.shiftKey);
      setCursor("default");
      return;
    }

    if (d.mode === "token" && d.token) {
      if (!d.moved) onTokenClick?.(d.token);
      else if (d.grabDX !== undefined) onTokenMove?.(d.token.id, d.token.x, d.token.y);
    } else if (d.mode === "fog" && d.moved) {
      const w0 = toWorld(d.startSX, d.startSY);
      const w1 = toWorld(sx, sy);
      const box = { x: Math.min(w0.x, w1.x), y: Math.min(w0.y, w1.y), w: Math.abs(w1.x - w0.x), h: Math.abs(w1.y - w0.y) };
      const tool = P.current.tool;
      if (tool === "reveal" || tool === "cover") onFogRect?.(tool === "reveal" ? "reveal" : "hide", box.x, box.y, box.w, box.h);
      else onBox?.(tool, box);
    } else if (d.mode === "pan" && !d.moved) {
      onBackgroundClick?.();
    }
    setCursor(P.current.isDM && P.current.tool !== "select" ? "crosshair" : "default");
    draw();
  }

  function onWheel(e: React.WheelEvent) {
    if (tv) return;
    const { sx, sy } = localCoords(e);
    zoomAt(sx, sy, e.deltaY < 0 ? 1.12 : 1 / 1.12);
  }

  // Wheel must be non-passive to stop page scroll.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const stop = (ev: WheelEvent) => ev.preventDefault();
    c.addEventListener("wheel", stop, { passive: false });
    return () => c.removeEventListener("wheel", stop);
  }, []);

  return (
    <div
      style={{ position: "absolute", inset: 0 }}
      onDragOver={(e) => {
        if (onDrop && (acceptDrag?.(e) ?? true)) {
          e.preventDefault();
          if (!dragOver) setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false);
      }}
      onDrop={(e) => {
        setDragOver(false);
        if (!onDrop) return;
        e.preventDefault();
        const { sx, sy } = localCoords(e);
        onDrop(e, toWorld(sx, sy));
      }}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(e) => {
          clearPress();
          liftFinger(e.pointerId);
          drag.current = null;
        }}
        onPointerLeave={() => {
          if (!drag.current && hoverRef.current) {
            hoverRef.current = null;
            draw();
          }
        }}
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
        style={{ width: "100%", height: "100%", display: "block", touchAction: "none", cursor: tv ? "none" : undefined }}
      />
      {dragOver && (
        <div style={{ position: "absolute", inset: 8, border: "2px dashed var(--accent)", borderRadius: 14, background: "rgba(99,102,241,.08)", pointerEvents: "none" }} />
      )}
      {mapLoading && (
        <div className="floating small" style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", padding: "8px 14px" }}>
          {tr("Loading map…")}
        </div>
      )}
      {map && !tv && (
        <div className="floating" style={{ position: "absolute", right: 12, bottom: 12, display: "flex", alignItems: "center", gap: 2, padding: 3 }}>
          <button className="icon-btn" title={tr("Zoom out (−)")} onClick={() => zoomCenter(1 / 1.2)}>−</button>
          <button className="btn btn-ghost btn-sm" title={isDM ? tr("Fit map to screen (0)") : tr("Fit the explored area to screen (0)")} onClick={() => fit()} style={{ minWidth: 54 }}>
            {zoomPct}%
          </button>
          <button className="icon-btn" title={tr("Zoom in (+)")} onClick={() => zoomCenter(1.2)}>+</button>
        </div>
      )}
    </div>
  );
}

/** Snap a token centre to the grid: odd sizes to cell centres, even sizes to intersections. */
export function snapToGrid(m: GameMap | null, size: number, x: number, y: number): { x: number; y: number } {
  if (!m || m.grid_type !== "square" || !m.grid_size) return { x, y };
  const g = m.grid_size;
  const half = Math.round(size) % 2 === 1 ? g / 2 : 0;
  return {
    x: Math.round((x - m.grid_offset_x - half) / g) * g + m.grid_offset_x + half,
    y: Math.round((y - m.grid_offset_y - half) / g) * g + m.grid_offset_y + half,
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** "#rrggbb" (or anything else) with an alpha. */
function withAlpha(color: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return `rgba(255,255,255,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
