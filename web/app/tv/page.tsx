"use client";

// The table screen: a TV, projector or spare monitor that shows what the players may see.
// It never signs in. It shows a code; the DM types it, and from then on says what it shows.

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Qr from "../../components/Qr";
import type { Ping, Rect } from "../../components/TableCanvas";
import { Logo } from "../../components/ui";
import { LanguageSwitch } from "../../components/Language";
import { ApiError, api, mediaUrl } from "../../lib/api";
import { tr } from "../../lib/i18n";
import { joinOrigin } from "../../lib/net";
import { barInches, cm } from "../../lib/ruler";
import type { CombatPublic, DiceRoll, GalleryImage, GameMap, ScreenSettings, ScreenView, Token } from "../../lib/types";
import { screenSocketUrl, useWS, type WSMessage } from "../../lib/useWS";

const TableCanvas = dynamic(() => import("../../components/TableCanvas"), { ssr: false });

const KEY = "gametable_tv";
const POLL_MS = 3000;
const ROLL_MS = 9000;

const readSecret = () => {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const saveSecret = (s: string) => {
  try {
    window.localStorage.setItem(KEY, s);
  } catch {
    /* private mode: a new code next time */
  }
};

export default function TvPage() {
  const router = useRouter();
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [house, setHouse] = useState<{ name: string; board: boolean }>({ name: "", board: false });
  const [on, setOn] = useState(false); // showing a table
  const [held, setHeld] = useState<string | null>(null); // paired with this table, which the house hasn't opened
  const [offline, setOffline] = useState(false);
  const [lan, setLan] = useState<string | null>(null);

  // --- which screen am I?
  const start = useCallback(async () => {
    const given = new URLSearchParams(window.location.hash.slice(1)).get("secret");
    if (given) {
      saveSecret(given);
      window.history.replaceState(null, "", window.location.pathname);
    }
    const known = given ?? readSecret();
    try {
      if (known) {
        const s = await api.screenState(known).catch((e) => {
          if (e instanceof ApiError && e.status === 404) return null; // forgotten: get a new code
          throw e;
        });
        if (s) {
          setSecret(known);
          setCode(s.code);
          setHouse({ name: s.house, board: s.board });
          setOn(s.connected);
          setHeld(s.held);
          setOffline(false);
          return;
        }
      }
      const n = await api.newScreen();
      saveSecret(n.secret);
      setSecret(n.secret);
      setCode(n.code);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    void start();
    api.house().then((h) => setLan(h.lan_address)).catch(() => undefined);
  }, [start]);

  // --- waiting: has a DM typed the code?
  useEffect(() => {
    if (on) return;
    const t = setInterval(() => void start(), POLL_MS);
    return () => clearInterval(t);
  }, [on, start]);

  if (on && secret) return <Table secret={secret} onOff={() => { setOn(false); void start(); }} />;

  const origin = joinOrigin(lan);
  return (
    <main className="tv tv-idle">
      <div className="tv-idle-head">
        <Logo size={44} />
        <strong>{house.name || "GameTable"}</strong>
      </div>
      <p className="tv-idle-lead">{tr("This screen can be your table")}</p>
      {code ? <div className="tv-code" aria-label={code.split("").join(" ")}>{code.split("").map((c, i) => <span key={i}>{c}</span>)}</div> : <div className="tv-code wait"><span>·</span><span>·</span><span>·</span><span>·</span></div>}
      <p className="tv-idle-how">
        {offline ? tr("Can't reach GameTable. Trying again…") : held ? tr("{0} starts here when the house opens the table.", held) : tr("DM: open your campaign, press 📺 Table screen and type this code.")}
      </p>
      <p className="tv-idle-at">{origin.replace(/^https?:\/\//, "")}</p>
      <div className="tv-idle-foot">
        {house.board && <button className="btn btn-lg" onClick={() => router.push("/tonight")}>{tr("Show tonight's tables here")}</button>}
        <FullScreenButton />
        <LanguageSwitch />
      </div>
    </main>
  );
}

function FullScreenButton() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  if (full || !document.documentElement.requestFullscreen) return null;
  return <button className="btn btn-lg" onClick={() => void document.documentElement.requestFullscreen().catch(() => undefined)}>⛶ {tr("Full screen")}</button>;
}

/** Keep the screen from going dark. Browsers only allow it on this same computer or over https. */
function useAwake() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const get = async () => {
      try {
        lock = (await navigator.wakeLock?.request("screen")) ?? null;
      } catch {
        /* not allowed here */
      }
    };
    const again = () => document.visibilityState === "visible" && void get();
    void get();
    document.addEventListener("visibilitychange", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}

const FIRST: { settings: ScreenSettings; view: ScreenView } = {
  settings: { diagonal_in: null, fine: 1, rotate: 0, tokens: "all", grid: true, turns: true, dice: true, qr: true },
  view: { mode: "fit", x: null, y: null, w: null, h: null, blank: false, calibrate: false },
};

function Table({ secret, onOff }: { secret: string; onOff: () => void }) {
  const [ready, setReady] = useState(false);
  const [map, setMap] = useState<GameMap | null>(null);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [image, setImage] = useState<GalleryImage | null>(null);
  const [combat, setCombat] = useState<CombatPublic | null>(null);
  const [pings, setPings] = useState<Ping[]>([]);
  const [roll, setRoll] = useState<DiceRoll | null>(null);
  const [{ settings, view }, setScreen] = useState(FIRST);
  const [table, setTable] = useState<{ name: string; link: string; lan_address: string | null } | null>(null);
  const [menu, setMenu] = useState(false);
  const link = useRef("");
  useAwake();

  const reload = useCallback(async () => {
    const s = await api.playerState(link.current);
    setMap(s.active_map);
    setTokens(s.tokens);
    setImage(s.active_image);
  }, []);

  const onMessage = useCallback((msg: WSMessage) => {
    switch (msg.type) {
      case "state": {
        setMap((msg.map as GameMap | null) ?? null);
        setTokens((msg.tokens as Token[]) ?? []);
        setImage((msg.active_image as GalleryImage | null) ?? null);
        setCombat((msg.combat as CombatPublic | null) ?? null);
        setScreen({ settings: { ...FIRST.settings, ...(msg.screen as typeof FIRST).settings }, view: { ...FIRST.view, ...(msg.screen as typeof FIRST).view } });
        const t = msg.table as { name: string; link: string; lan_address: string | null };
        link.current = t.link;
        setTable(t);
        setReady(true);
        break;
      }
      case "screen": {
        const s = msg.screen as typeof FIRST;
        setScreen({ settings: { ...FIRST.settings, ...s.settings }, view: { ...FIRST.view, ...s.view } });
        break;
      }
      case "screen_off":
        onOff();
        break;
      case "tokens":
        setTokens(msg.tokens as Token[]);
        break;
      case "fog":
        setMap((m) => (m && m.id === msg.map_id ? { ...m, fog: msg.fog as GameMap["fog"] } : m));
        break;
      case "map_update":
        setMap((m) => (m && m.id === msg.map_id ? { ...m, ...(msg.map as Partial<GameMap>) } : m));
        break;
      case "active_map":
      case "active_image":
        void reload().catch(() => undefined);
        break;
      case "combat":
        setCombat((msg.combat as CombatPublic | null) ?? null);
        break;
      case "dice_roll":
        setRoll(msg.roll as DiceRoll);
        break;
      case "ping": {
        const p: Ping = { id: Math.random(), x: Number(msg.x), y: Number(msg.y), color: String(msg.color || "#fbbf24"), name: String(msg.name || ""), at: performance.now() };
        setPings((prev) => [...prev.filter((q) => p.at - q.at < 3000), p]);
        break;
      }
    }
  }, [onOff, reload]);
  const { status, send } = useWS(screenSocketUrl(secret), onMessage);

  // The line dropped: is this still our table?
  useEffect(() => {
    if (status !== "closed") return;
    const ask = () => api.screenState(secret).then((s) => { if (!s.connected) onOff(); }).catch((e) => { if (e instanceof ApiError && e.status === 404) onOff(); });
    void ask();
    const t = setInterval(ask, POLL_MS);
    return () => clearInterval(t);
  }, [status, secret, onOff]);

  // A roll stays up long enough for the table to read it.
  useEffect(() => {
    if (!roll) return;
    const t = setTimeout(() => setRoll(null), ROLL_MS);
    return () => clearTimeout(t);
  }, [roll]);

  // Token pictures: only what a player may see.
  const [art, setArt] = useState<Record<string, string | null>>({});
  const asked = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const id of new Set(tokens.map((t) => t.creature_id).filter((x): x is string => !!x))) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      api.playerCreature(link.current, id).then((c) => setArt((a) => ({ ...a, [id]: c.token_image_path }))).catch(() => undefined);
    }
  }, [tokens]);

  // The mouse shows the menu for a moment.
  const hide = useRef<number | undefined>(undefined);
  const wake = () => {
    setMenu(true);
    window.clearTimeout(hide.current);
    hide.current = window.setTimeout(() => setMenu(false), 3500);
  };

  const ppi = useMemo(() => {
    if (!settings.diagonal_in) return null;
    return (Math.hypot(window.screen.width, window.screen.height) / settings.diagonal_in) * settings.fine;
  }, [settings.diagonal_in, settings.fine]);

  const shown = useMemo(
    () => (settings.tokens === "none" ? [] : settings.tokens === "no_party" ? tokens.filter((t) => !t.owner_seat_id) : tokens),
    [tokens, settings.tokens],
  );
  const active = combat?.current_id ? combat.entries.find((e) => e.id === combat.current_id) ?? null : null;
  const onRect = useCallback((rect: Rect) => send({ type: "screen_rect", rect }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const turns = !!combat && settings.turns;
  const [top, setTop] = useState(0);
  const strip = useCallback((el: HTMLDivElement | null) => setTop(el ? el.offsetHeight : 0), []);

  const quarter = settings.rotate % 180 !== 0;
  const joinUrl = table ? `${joinOrigin(table.lan_address)}/play/${table.link}` : "";
  const welcome = ready && !map && !image;

  return (
    <main className={`tv ${menu ? "" : "tv-quiet"}`} onPointerMove={wake} onPointerDown={wake}>
      <div className="tv-turned" style={{ width: quarter ? "100vh" : "100vw", height: quarter ? "100vw" : "100vh", transform: `translate(-50%, -50%) rotate(${settings.rotate}deg)` }}>
        {map && (
          <TableCanvas
            key={`${quarter}`}
            map={map}
            tokens={shown}
            isDM={false}
            tokenImage={(t) => (t.creature_id ? art[t.creature_id] ?? null : null)}
            activeTokenId={active?.token_id ?? null}
            pings={pings}
            tv={{ mode: view.mode, x: view.x, y: view.y, w: view.w, h: view.h, ppi, grid: settings.grid, top: turns ? top : 0, onRect }}
          />
        )}

        {turns && !image && <Turns ref_={strip} combat={combat} tokens={tokens} art={art} />}
        {welcome && table && (
          <div className="tv-welcome">
            <p className="tv-idle-lead">{tr("Welcome to")}</p>
            <h1>{table.name}</h1>
            <Qr text={joinUrl} alt={tr("QR code to join the table")} />
            <p>{tr("Scan to join with your phone. No app, no account.")}</p>
          </div>
        )}
        {image && (
          <div className="tv-image">
            { }
            <img src={mediaUrl(image.image_path) ?? ""} alt={image.name} />
          </div>
        )}
        {settings.dice && roll && <BigRoll key={roll.id} roll={roll} />}
        {settings.qr && !welcome && table && (
          <div className="tv-qr">
            <Qr text={joinUrl} alt={tr("QR code to join the table")} />
            <span>{tr("Scan to join")}</span>
          </div>
        )}
        {view.calibrate && <Calibrate ppi={ppi} diagonal={settings.diagonal_in} />}
      </div>

      {view.blank && <div className="tv-blank" />}
      {status !== "open" && ready && <div className="tv-line">{tr("Reconnecting…")}</div>}
      {menu && (
        <div className="tv-menu">
          <FullScreenButton />
          <button className="btn btn-lg" onClick={() => { try { window.localStorage.removeItem(KEY); } catch { /* private mode */ } window.location.reload(); }}>{tr("Leave this table")}</button>
          <LanguageSwitch />
        </div>
      )}
    </main>
  );
}

function Turns({ combat, tokens, art, ref_ }: { combat: CombatPublic; tokens: Token[]; art: Record<string, string | null>; ref_: (el: HTMLDivElement | null) => void }) {
  const byId = new Map(tokens.map((t) => [t.id, t]));
  // Start with whoever acts now, then who comes next: that's what people look up to see.
  const at = Math.max(0, combat.entries.findIndex((e) => e.id === combat.current_id));
  const order = [...combat.entries.slice(at), ...combat.entries.slice(0, at)];
  return (
    <div className="tv-turns" ref={ref_}>
      <div className="tv-round"><small>{tr("Round")}</small><b>{combat.round}</b></div>
      {combat.hidden_turn && <div className="tv-turn now"><span className="tv-av">🎭</span><span className="tv-who"><b>{tr("The DM")}</b></span></div>}
      {order.map((e, i) => {
        const t = e.token_id ? byId.get(e.token_id) : undefined;
        const img = t?.creature_id ? mediaUrl(art[t.creature_id]) : null;
        const now = e.id === combat.current_id;
        return (
          <div key={e.id} className={`tv-turn ${now ? "now" : ""}`}>
            { }
            {img ? <img className="tv-av" src={img} alt="" /> : <span className="tv-av" style={{ background: t?.color ?? "#3b3b4b" }}>{e.name.slice(0, 1)}</span>}
            <span className="tv-who">
              <b>{e.name}</b>
              {!now && i === (combat.hidden_turn ? 0 : 1) && <small>{tr("Next")}</small>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function BigRoll({ roll }: { roll: DiceRoll }) {
  const groups = roll.detail.groups ?? [];
  const d20 = groups.length && groups[0].sides === 20 && groups[0].rolls.length === 1 ? groups[0].rolls[0] : null;
  return (
    <div className={`tv-roll ${d20 === 20 ? "best" : d20 === 1 ? "worst" : ""}`} role="status">
      <span className="tv-roll-who">{roll.roller_name}{roll.detail.label ? ` · ${roll.detail.label}` : ""}</span>
      <b>{roll.total}</b>
      <span className="tv-roll-how">
        {roll.formula}
        {groups.some((g) => g.rolls.length) && ` = ${groups.map((g, i) => `${g.sign < 0 ? "− " : i ? "+ " : ""}${g.rolls.join(" + ")}`).join(" ")}`}
        {roll.detail.modifier ? ` ${roll.detail.modifier < 0 ? "−" : "+"} ${Math.abs(roll.detail.modifier)}` : ""}
      </span>
    </div>
  );
}

/** Bars to measure with a ruler, so an inch on the map is an inch on the table. */
function Calibrate({ ppi, diagonal }: { ppi: number | null; diagonal: number | null }) {
  const n = barInches(diagonal);
  if (!ppi) return <div className="tv-cal"><p>{tr("Type the size of this screen on the DM's page first.")}</p></div>;
  return (
    <div className="tv-cal">
      <p>{tr("Measure this bar with a ruler")}</p>
      <div className="tv-bar" style={{ width: ppi * n }}>
        {Array.from({ length: n }, (_, i) => <span key={i} style={{ width: ppi }} />)}
      </div>
      <p><b>{tr("{0} inches = {1} cm", n, cm(n))}</b></p>
      <div className="tv-square" style={{ width: ppi, height: ppi }}>1″</div>
      <p>{tr("If it is longer or shorter, correct it on the DM's page.")}</p>
    </div>
  );
}
