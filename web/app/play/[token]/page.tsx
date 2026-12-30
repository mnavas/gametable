"use client";

import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CardEditor, CardFace, KINDS, cardEventText, type CardDraft } from "../../../components/Cards";
import { StatusEditor, TurnStrip } from "../../../components/Combat";
import DicePanel from "../../../components/DicePanel";
import type { Ping } from "../../../components/TableCanvas";
import { ConnectionDot, Logo, Modal, friendlyError, useUI } from "../../../components/ui";
import { ApiError, api, mediaUrl } from "../../../lib/api";
import type { Card, CardEvent, CombatPublic, Creature, DiceRoll, GalleryImage, GameMap, Note, Seat, SeatClaim, Token, Viewer } from "../../../lib/types";
import { playerSocketUrl, useWS, type WSMessage } from "../../../lib/useWS";
import { tr } from "../../../lib/i18n";

const TableCanvas = dynamic(() => import("../../../components/TableCanvas"), { ssr: false });

const NAME_KEY = "gametable_player_name";

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [...list, item];
  const copy = [...list];
  copy[i] = item;
  return copy;
}

/** "table" (name, who's here, dice) is its own tab on phones; beside the map elsewhere. */
type View = "map" | "image" | "notes" | "cards" | "table";

const NARROW = "(max-width: 760px)";
function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(NARROW);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}

export default function PlayerPage() {
  const { token } = useParams<{ token: string }>();
  const { toast, confirm } = useUI();

  const [fatal, setFatal] = useState<{ title: string; body: string; retry?: boolean; waiting?: boolean } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [campaignName, setCampaignName] = useState("");
  const [map, setMap] = useState<GameMap | null>(null);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [activeImage, setActiveImage] = useState<GalleryImage | null>(null);
  const [seatId, setSeatId] = useState<string | null>(null);
  const [rolls, setRolls] = useState<DiceRoll[]>([]);
  const narrow = useNarrow();
  const [seenRollId, setSeenRollId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [unreadNotes, setUnreadNotes] = useState(false);
  const [view, setView] = useState<View>("map");
  const [detail, setDetail] = useState<Creature | null>(null);
  const [playerName, setPlayerName] = useState("");
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [claim, setClaim] = useState<SeatClaim | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const claimRef = useRef<SeatClaim | null>(null);
  const viewRef = useRef<View>("map");
  viewRef.current = view;
  const notesRef = useRef<Note[]>([]);
  notesRef.current = notes;
  const [cards, setCards] = useState<Card[]>([]);
  const [unseenCards, setUnseenCards] = useState<Set<string>>(new Set());
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<{ card: Card | null } | null>(null);
  const [giveTo, setGiveTo] = useState("");
  const seatsRef = useRef<Seat[]>([]);
  const [combat, setCombat] = useState<CombatPublic | null>(null);
  const combatRef = useRef<CombatPublic | null>(null);
  const [pings, setPings] = useState<Ping[]>([]);
  const [focus, setFocus] = useState<{ x: number; y: number; n: number } | null>(null);
  const [yourTurn, setYourTurn] = useState(0);
  const [initFor, setInitFor] = useState<boolean>(false);
  const cardsRef = useRef<Card[]>([]);
  cardsRef.current = cards;

  const seatStoreKey = `gametable_seat_${token}`;
  const storeClaim = useCallback(
    (c: SeatClaim | null) => {
      claimRef.current = c;
      setClaim(c);
      try {
        if (c) window.localStorage.setItem(seatStoreKey, JSON.stringify(c));
        else window.localStorage.removeItem(seatStoreKey);
      } catch {
        /* private mode — in-memory only */
      }
    },
    [seatStoreKey],
  );

  const reloadState = useCallback(async () => {
    const s = await api.playerState(token, claimRef.current?.claim_token);
    setCampaignName(s.campaign_name);
    setMap(s.active_map);
    setTokens(s.tokens);
    setActiveImage(s.active_image);
    setSeatId(s.seat_id);
    return s;
  }, [token]);

  const onMessage = useCallback(
    (msg: WSMessage) => {
      switch (msg.type) {
        case "state":
          setMap((msg.map as GameMap | null) ?? null);
          setTokens((msg.tokens as Token[]) ?? []);
          setActiveImage((msg.active_image as GalleryImage | null) ?? null);
          if (Array.isArray(msg.cards)) setCards(msg.cards as Card[]);
          if ("combat" in msg) {
            combatRef.current = (msg.combat as CombatPublic | null) ?? null;
            setCombat(combatRef.current);
          }
          break;
        case "combat": {
          const next = (msg.combat as CombatPublic | null) ?? null;
          const prev = combatRef.current;
          combatRef.current = next;
          setCombat(next);
          const me = claimRef.current?.seat_id;
          const cur = next?.entries.find((e) => e.id === next.current_id);
          if (next && !prev) toast(tr("⚔ A fight breaks out! The turn order is at the top of the map."), { kind: "ok" });
          else if (!next && prev) toast(tr("The fight is over."));
          if (next && me && cur?.owner_seat_id === me && (prev?.current_id !== next.current_id || prev?.round !== next.round)) {
            setYourTurn((n) => n + 1);
            if (viewRef.current !== "map") toast(tr("Your turn, {0}!", cur.name), { kind: "ok", action: { label: tr("Map"), run: () => openView("map") } });
            try {
              navigator.vibrate?.([80, 60, 80]);
            } catch {
              /* not on this device */
            }
          }
          break;
        }
        case "ping": {
          const p: Ping = { id: Math.random(), x: Number(msg.x), y: Number(msg.y), color: String(msg.color || "#fbbf24"), name: String(msg.name || ""), at: performance.now() };
          setPings((prev) => [...prev.filter((q) => p.at - q.at < 3000), p]);
          if (msg.lead) {
            setFocus((f) => ({ x: p.x, y: p.y, n: (f?.n ?? 0) + 1 }));
            if (viewRef.current !== "map") {
              openView("map");
              toast(tr("👀 The DM wants you to look at something"));
            }
          }
          break;
        }
        case "cards": {
          const next = (msg.cards as Card[]) ?? [];
          const known = new Set(cardsRef.current.map((c) => c.id));
          const arrived = next.filter((c) => !known.has(c.id)).map((c) => c.id);
          setCards(next);
          const ev = msg.event as CardEvent | undefined;
          const line = ev && cardEventText(ev, seatsRef.current, { dm: false, mySeat: claimRef.current?.seat_id ?? null });
          if (arrived.length && viewRef.current !== "cards") setUnseenCards((u) => new Set([...u, ...arrived]));
          if (line) {
            const id = ev?.card_id && next.some((c) => c.id === ev.card_id) ? ev.card_id : null;
            toast(line, { action: { label: id ? tr("Show") : tr("Cards"), run: () => { openView("cards"); if (id) setOpenCardId(id); } } });
          }
          break;
        }
        case "presence":
          setViewers((msg.viewers as Viewer[]) ?? []);
          break;
        case "notes": {
          const next = (msg.notes as Note[]) ?? [];
          const known = new Set(notesRef.current.map((n) => n.id));
          const fresh = next.filter((n) => !known.has(n.id));
          setNotes(next);
          if (fresh.length) {
            if (viewRef.current !== "notes") setUnreadNotes(true);
            toast(tr("New handout from the DM · {0}", fresh[0].title), { action: { label: tr("Read"), run: () => openView("notes") } });
          }
          if (next.length === 0) setView((v) => (v === "notes" ? "map" : v));
          break;
        }
        case "seats": {
          const incoming = (msg.seats as Seat[]) ?? [];
          setSeats((prev) => {
            const byId = new Map(prev.map((s) => [s.id, s]));
            return incoming.map((s) => ({ ...byId.get(s.id), ...s }));
          });
          // The DM freed our character: forget the claim.
          const mine = claimRef.current;
          if (mine && !incoming.some((s) => s.id === mine.seat_id && s.claimed)) {
            storeClaim(null);
            setSeatId(null);
            toast(tr("The DM freed your character — pick one again when you're ready."));
          }
          break;
        }
        case "tokens": // everything you may see, every time
          setTokens(msg.tokens as Token[]);
          break;
        case "map_update":
          setMap((m) => (m && m.id === msg.map_id ? { ...m, ...(msg.map as Partial<GameMap>) } : m));
          break;
        case "dice_roll":
          setRolls((prev) => [msg.roll as DiceRoll, ...prev]);
          break;
        case "fog":
          setMap((m) => (m && m.id === msg.map_id ? { ...m, fog: msg.fog as GameMap["fog"] } : m));
          break;
        case "active_image":
          reloadState()
            .then((s) => {
              if (msg.image_id && s.active_image) {
                setView("image");
                toast(tr("The DM is showing you · {0}", s.active_image.name));
              } else setView((v) => (v === "image" ? "map" : v));
            })
            .catch(() => undefined);
          break;
        case "active_map":
          reloadState()
            .then((s) => {
              if (s.active_map) {
                setView((v) => (v === "notes" ? v : s.active_image ? v : "map"));
                toast(tr("The DM opened a new map · {0}", s.active_map.name));
              }
            })
            .catch(() => undefined);
          break;
      }
    },
     
    [reloadState, storeClaim, toast],
  );

  const { send, status } = useWS(loaded ? playerSocketUrl(token, claim?.claim_token) : null, onMessage);

  const load = useCallback(async () => {
    setFatal((f) => (f?.waiting ? f : null));
    try {
      const saved = window.localStorage.getItem(seatStoreKey);
      if (saved) {
        const c = JSON.parse(saved) as SeatClaim;
        claimRef.current = c;
        setClaim(c);
      }
      setPlayerName(window.localStorage.getItem(NAME_KEY) ?? "");
    } catch {
      /* ignore */
    }
    try {
      const s = await reloadState();
      if (claimRef.current && !s.seat_id) storeClaim(null); // stale claim (DM reset it)
      setRolls(await api.playerDiceLog(token));
      setNotes(await api.playerNotes(token).catch(() => []));
      const ss = await api.playerSeats(token).catch(() => [] as Seat[]);
      setSeats(ss);
      if (ss.length > 0 && !claimRef.current) setShowPicker(true);
      setFatal(null);
      setLoaded(true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 423) {
        setLoaded(false);
        setFatal({ title: tr("Your table isn't open yet"), body: tr("The house opens it. Stay here: the game appears by itself."), waiting: true });
      } else if (e instanceof ApiError && (e.status === 404 || e.status === 401 || e.status === 403)) {
        setFatal({
          title: tr("This table link doesn't work"),
          body: tr("The DM may have replaced it with a new one. Ask them for the current link."),
        });
      } else {
        setFatal({ title: tr("Can't reach the table"), body: friendlyError(e, tr("Something went wrong.")), retry: true });
      }
    }
  }, [reloadState, seatStoreKey, storeClaim, token]);

  useEffect(() => {
    load();
  }, [load]);

  // Outside, waiting for the house. Or inside, and the line dropped: was the table closed?
  const waiting = !!fatal?.waiting;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [waiting, load]);
  useEffect(() => {
    if (!loaded || status !== "closed") return;
    const t = setTimeout(() => api.playerState(token, claimRef.current?.claim_token).catch((e) => { if (e instanceof ApiError && e.status === 423) void load(); }), 600);
    return () => clearTimeout(t);
  }, [loaded, status, token, load]);

  // Announce the player's name to the table (debounced) and remember it.
  useEffect(() => {
    if (!loaded || status !== "open") return;
    const t = setTimeout(() => {
      send({ type: "presence", name: playerName.trim() || claim?.name || tr("Player") });
      try {
        window.localStorage.setItem(NAME_KEY, playerName.trim());
      } catch {
        /* ignore */
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerName, loaded, status, claim?.name]);

  function openView(v: View) {
    setView(v);
    if (v === "notes") setUnreadNotes(false);
  }
  seatsRef.current = seats;
  // leaving the Cards view: what was new there has been seen
  useEffect(() => {
    if (view !== "cards") return;
    return () => setUnseenCards(new Set());
  }, [view]);

  const mySeat = claim?.seat_id ?? null;
  const myCards = cards.filter((c) => c.location === "seat" && mySeat && c.holder_seat_id === mySeat);
  const tableCards = cards.filter((c) => c.location === "party");
  const openCard = cards.find((c) => c.id === openCardId) ?? null;

  async function cardAction(c: Card, to: "me" | "party" | "seat" | "dm", seat?: string) {
    try {
      await api.playerMoveCard(token, claim?.claim_token, c.id, to, seat);
      const name = seats.find((x) => x.id === seat)?.name ?? "them";
      toast(to === "me" ? tr("In your pack · {0}", c.title) : to === "party" ? tr("On the party table · {0}", c.title) : to === "dm" ? tr("Handed back to the DM · {0}", c.title) : tr("Given to {0} · {1}", name, c.title), { kind: "ok" });
      if (to !== "me") setOpenCardId(null);
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't move the card.")), { kind: "error" });
    }
  }

  async function savePlayerCard(original: Card | null, d: CardDraft, image: File | null | "clear") {
    try {
      const body = { kind: d.kind, title: d.title, tagline: d.tagline, body: d.body, fields: d.fields };
      let c = original
        ? await api.playerUpdateCard(token, claim?.claim_token, original.id, body)
        : await api.playerCreateCard(token, claim?.claim_token, body);
      if (image instanceof File) c = await api.playerCardImage(token, claim?.claim_token, c.id, image);
      setCards((prev) => (prev.some((x) => x.id === c.id) ? prev.map((x) => (x.id === c.id ? c : x)) : [...prev, c]));
      setEditingCard(null);
      toast(original ? tr("Saved · {0}", c.title) : tr("In your pack · {0}", c.title), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't save the card.")), { kind: "error" });
    }
  }

  async function deletePlayerCard(c: Card) {
    const ok = await confirm({ title: tr("Delete “{0}”?", c.title), body: tr("The card is gone for everyone."), confirmLabel: tr("Delete"), danger: true });
    if (!ok) return;
    try {
      await api.playerDeleteCard(token, claim?.claim_token, c.id);
      setCards((prev) => prev.filter((x) => x.id !== c.id));
      setOpenCardId(null);
      setEditingCard(null);
      toast(tr("Deleted · {0}", c.title));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't delete the card.")), { kind: "error" });
    }
  }
  // On a wide screen the table panel is always beside the map: no "table" view there.
  const shown: View = view === "table" && !narrow ? "map" : view;
  const tablePanelVisible = !narrow || shown === "table";
  useEffect(() => {
    if (tablePanelVisible && rolls[0]) setSeenRollId(rolls[0].id);
  }, [tablePanelVisible, rolls]);
  const newRoll = !!rolls[0] && rolls[0].id !== seenRollId && !tablePanelVisible;

  async function pickSeat(seat: Seat) {
    if (seat.claimed) return;
    const name = playerName.trim();
    try {
      const c = await api.claimSeat(token, seat.id, name || tr("Player"));
      storeClaim(c);
      setShowPicker(false);
      await reloadState();
      toast(tr("You're playing {0} — drag your token (green ring) to move", c.name), { kind: "ok", ms: 5000 });
    } catch {
      toast(tr("Someone just picked {0}. Choose another character.", seat.name), { kind: "error" });
      setSeats(await api.playerSeats(token).catch(() => seats));
    }
  }

  async function leaveSeat() {
    const c = claimRef.current;
    storeClaim(null); // clear first, so the seats broadcast isn't read as "the DM freed you"
    if (c) await api.releaseSeat(token, c.claim_token).catch(() => undefined);
    await reloadState().catch(() => undefined);
    setSeats(await api.playerSeats(token).catch(() => seats));
    toast(tr("You left {0} — someone else can pick it now", c?.name ?? tr("your character")));
  }

  // Token art: fetch each creature's PUBLIC card once (hidden creatures 404 → plain disc).
  const [art, setArt] = useState<Record<string, string | null>>({});
  const artAsked = useRef<Set<string>>(new Set());
  useEffect(() => {
    const ids = Array.from(new Set(tokens.map((t) => t.creature_id).filter((x): x is string => !!x)));
    for (const id of ids) {
      if (artAsked.current.has(id)) continue;
      artAsked.current.add(id);
      api
        .playerCreature(token, id)
        .then((c) => setArt((a) => ({ ...a, [id]: c.token_image_path })))
        .catch(() => setArt((a) => ({ ...a, [id]: null })));
    }
  }, [tokens, token]);

  const isOwn = (t: Token) => !!seatId && t.owner_seat_id === seatId;
  const myToken = tokens.find(isOwn);
  const initKey = `gametable_init_${token}_${claim?.seat_id ?? ""}`;

  async function rollInitiative(bonus: number) {
    setInitFor(false);
    try {
      window.localStorage.setItem(initKey, String(bonus));
    } catch {
      /* private mode */
    }
    try {
      const r = await api.playerRollInitiative(token, claim?.claim_token, bonus);
      combatRef.current = r.combat;
      setCombat(r.combat);
      toast(tr("🎲 Initiative {0}", r.total), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't roll initiative.")), { kind: "error" });
    }
  }

  async function setMyStatus(patch: { hp?: number | null; hp_max?: number | null; conditions?: string[] }) {
    if (!myToken) return;
    setTokens((prev) => prev.map((t) => (t.id === myToken.id ? { ...t, ...patch } : t)));
    try {
      const u = await api.playerTokenStatus(token, claim?.claim_token, myToken.id, patch);
      setTokens((prev) => upsert(prev, u));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't save that.")), { kind: "error" });
    }
  }

  async function onTokenClick(t: Token) {
    if (!t.creature_id) return;
    try {
      setDetail(await api.playerCreature(token, t.creature_id));
    } catch {
      toast(tr("The DM hasn't shared any details about {0}.", t.label || tr("that")));
    }
  }

  // ------------------------------------------------------------- render ---
  if (fatal)
    return (
      <main className="empty" style={{ height: "100vh" }}>
        <Logo size={44} />
        <p className="empty-title">{fatal.title}</p>
        <span style={{ maxWidth: 420 }}>{fatal.body}</span>
        {fatal.retry && <button className="btn btn-primary" onClick={load}>{tr("Try again")}</button>}
      </main>
    );
  if (!loaded)
    return (
      <main className="empty" style={{ height: "100vh" }}>
        <Logo size={36} />
        {tr("Joining the table…")}
      </main>
    );

  const claimedSeat = claim ? seats.find((s) => s.id === claim.seat_id) : null;

  return (
    <div style={{ display: "grid", gridTemplateRows: narrow ? "auto 1fr" : "52px 1fr", height: "100dvh", overflow: "hidden" }}>
      <header style={narrow ? { ...topbar, flexWrap: "wrap", rowGap: 6, padding: "6px 8px" } : topbar}>
        <Logo size={24} />
        <h1 className="ellipsis" style={{ fontSize: narrow ? 14 : 16, margin: 0, maxWidth: narrow ? "none" : 280, flex: narrow ? 1 : undefined, minWidth: 0 }} title={campaignName}>{campaignName}</h1>
        <div className="tabs" style={narrow ? { order: 10, width: "100%" } : { marginLeft: 12 }}>
          <button className={`tab ${shown === "map" ? "active" : ""}`} onClick={() => openView("map")} style={{ padding: "5px 12px" }}>{tr("🗺 Map")}</button>
          <button
            className={`tab ${shown === "image" ? "active" : ""}`}
            onClick={() => openView("image")}
            disabled={!activeImage}
            title={activeImage ? activeImage.name : tr("The DM isn't showing an image right now")}
            style={{ padding: "5px 12px", opacity: activeImage ? 1 : 0.45 }}
          >
            {tr("🖼 Handout")}{activeImage && view !== "image" && <span className="dot" style={{ background: "var(--accent)", marginLeft: 4 }} />}
          </button>
          <button
            className={`tab ${shown === "notes" ? "active" : ""}`}
            onClick={() => openView("notes")}
            disabled={notes.length === 0}
            title={notes.length ? tr("Notes the DM shared") : tr("No notes shared yet")}
            style={{ padding: "5px 12px", opacity: notes.length ? 1 : 0.45 }}
          >
            {tr("📜 Notes")}{" "}{notes.length > 0 && <span className="count">{notes.length}</span>}
            {unreadNotes && <span className="dot" style={{ background: "var(--accent)", marginLeft: 2 }} />}
          </button>
          <button
            className={`tab ${shown === "cards" ? "active" : ""}`}
            onClick={() => openView("cards")}
            title={tr("Items, quests, spells: your pack and the party table")}
            style={{ padding: "5px 12px" }}
          >
            {tr("🃏 Cards")}{" "}{myCards.length + tableCards.length > 0 && <span className="count">{myCards.length + tableCards.length}</span>}
            {unseenCards.size > 0 && view !== "cards" && <span className="dot" style={{ background: "var(--accent)", marginLeft: 2 }} />}
          </button>
          {narrow && (
            <button className={`tab ${shown === "table" ? "active" : ""}`} onClick={() => openView("table")} style={{ padding: "5px 12px" }} title={tr("Dice and who's at the table")}>
              {tr("🎲 Dice")}{newRoll && <span className="dot" style={{ background: "var(--accent)", marginLeft: 4 }} />}
            </button>
          )}
        </div>
        {!narrow && <div style={{ flex: 1 }} />}
        <ConnectionDot status={status} />
        {seats.length > 0 &&
          (claim ? (
            <button className="btn" onClick={() => setShowPicker(true)} title={tr("Your character — click to change")}>
              {claimedSeat?.token_image_path ? (
                 
                <img src={mediaUrl(claimedSeat.token_image_path) ?? ""} alt="" className="thumb" style={{ width: 22, height: 22, border: `2px solid ${claim.color}` }} />
              ) : (
                <span className="dot" style={{ background: claim.color }} />
              )}
              {!narrow && claim.name}
            </button>
          ) : (
            <button className="btn btn-primary" onClick={() => setShowPicker(true)}>{narrow ? tr("🎭 Pick") : tr("🎭 Pick your character")}</button>
          ))}
      </header>

      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 300px", minHeight: 0 }}>
        <main style={{ position: "relative", background: "var(--canvas)", minWidth: 0, display: narrow && shown === "table" ? "none" : undefined }}>
          {shown === "cards" ? (
            <div style={{ position: "absolute", inset: 0, overflowY: "auto", padding: narrow ? "16px 12px 28px" : "26px 24px 40px" }}>
              <div style={{ maxWidth: 1040, margin: "0 auto", display: "grid", gap: 28 }}>
                <section>
                  <div className="cards-head">
                    <h2>🎒 {claim ? tr("{0}'s pack", claim.name) : tr("Your pack")} {myCards.length > 0 && <span className="count">{myCards.length}</span>}</h2>
                    {claim && <button className="btn btn-primary" onClick={() => setEditingCard({ card: null })} title={tr("A card for a spell, an ability, gear…")}>{tr("＋ New card")}</button>}
                  </div>
                  {!claim ? (
                    <div className="cards-empty">
                      <span>🎭</span>
                      <p>{tr("Pick your character to carry cards and make your own.")}</p>
                      {seats.length > 0 && <button className="btn btn-primary" onClick={() => setShowPicker(true)}>{tr("Pick your character")}</button>}
                    </div>
                  ) : myCards.length === 0 ? (
                    <div className="cards-empty">
                      <span>🎒</span>
                      <p>{tr("Nothing in your pack yet. Take a card from the party table, or make one for your spells and gear.")}</p>
                    </div>
                  ) : (
                    <div className="gc-grid">
                      {myCards.map((c) => (
                        <CardFace key={c.id} card={c} seats={seats} compact mySeat={mySeat} ribbon={unseenCards.has(c.id) ? "new" : null} onClick={() => { setOpenCardId(c.id); setGiveTo(""); }} />
                      ))}
                    </div>
                  )}
                </section>
                <section>
                  <div className="cards-head">
                    <h2>{tr("👥 Party table")}{" "}{tableCards.length > 0 && <span className="count">{tableCards.length}</span>}</h2>
                    <span className="faint small">{tr("Everyone sees these. Take one to carry it.")}</span>
                  </div>
                  {tableCards.length === 0 ? (
                    <div className="cards-empty">
                      <span>🕯</span>
                      <p>{tr("Nothing on the table yet. Quests and loot the DM shares land here.")}</p>
                    </div>
                  ) : (
                    <div className="gc-grid">
                      {tableCards.map((c) => (
                        <CardFace key={c.id} card={c} seats={seats} compact mySeat={mySeat} ribbon={unseenCards.has(c.id) ? "new" : null} onClick={() => { setOpenCardId(c.id); setGiveTo(""); }} />
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          ) : shown === "notes" ? (
            <div style={{ position: "absolute", inset: 0, overflowY: "auto", padding: "28px 24px" }}>
              <div style={{ maxWidth: 680, margin: "0 auto", display: "grid", gap: 16 }}>
                {notes.map((n) => (
                  <article key={n.id} className="card" style={{ padding: "18px 22px" }}>
                    <h2 style={{ margin: "0 0 10px", fontSize: 19 }}>{n.title}</h2>
                    <div style={{ whiteSpace: "pre-wrap", color: "#cfd0da", lineHeight: 1.65 }}>{n.body || <span className="faint">{tr("(empty)")}</span>}</div>
                  </article>
                ))}
              </div>
            </div>
          ) : shown === "image" && activeImage ? (
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 20 }}>
              { }
              <img src={mediaUrl(activeImage.image_path) ?? ""} alt={activeImage.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 8, boxShadow: "0 20px 50px rgba(0,0,0,.5)" }} />
              <div className="floating small" style={{ position: "absolute", top: 12, left: "50%", transform: "translateX(-50%)", padding: "6px 12px" }}>
                🖼 {activeImage.name}
              </div>
            </div>
          ) : map ? (
            <>
              <TableCanvas
                map={map}
                tokens={tokens}
                isDM={false}
                isOwn={isOwn}
                tokenImage={(t) => (t.creature_id ? art[t.creature_id] ?? null : null)}
                canMoveToken={isOwn}
                onTokenMove={(id, x, y) => send({ type: "token_move", token_id: id, x, y })}
                onTokenClick={onTokenClick}
                activeTokenId={combat?.entries.find((e) => e.id === combat.current_id)?.token_id ?? null}
                pings={pings}
                onPing={(x, y) => send({ type: "ping", x, y })}
                focus={focus}
              />
              {combat && (
                <TurnStrip
                  round={combat.round}
                  entries={combat.entries}
                  currentId={combat.current_id}
                  hiddenTurn={combat.hidden_turn}
                  tokens={tokens}
                  tokenImage={(t) => (t.creature_id ? art[t.creature_id] ?? null : null)}
                  mySeatId={mySeat}
                  onRollInitiative={() => setInitFor(true)}
                  onPick={(e) => {
                    const t = tokens.find((x) => x.id === e.token_id);
                    if (t) setFocus((f) => ({ x: t.x, y: t.y, n: (f?.n ?? 0) + 1 }));
                  }}
                />
              )}
              {yourTurn > 0 && <div key={yourTurn} className="your-turn">{tr("⚔ Your turn!")}</div>}
              <div className="floating small muted" style={{ position: "absolute", left: 12, bottom: 12, padding: "7px 12px", maxWidth: "70%", display: narrow ? "none" : undefined }}>
                {myToken
                  ? narrow
                    ? <>{tr("Drag")}{" "}<strong style={{ color: "var(--ok)" }}>{myToken.label}</strong>{" "}{tr("to move · tap a token for details")}</>
                    : <>{tr("Drag")}{" "}<strong style={{ color: "var(--ok)" }}>{myToken.label}</strong>{" "}{tr("(green ring) to move · click any token for details · Alt+click to ping")}</>
                  : claim
                    ? tr("{0} isn't on this map yet — the DM will place you.", claim.name)
                    : seats.length
                      ? tr("Watching. Pick a character to move your own token.")
                      : tr("Click a token for details · drag to look around · scroll to zoom")}
              </div>
            </>
          ) : (
            <div className="empty" style={{ height: "100%" }}>
              <span style={{ fontSize: 40 }}>🕯</span>
              <p className="empty-title">{tr("Waiting for the DM")}</p>
              <span>{tr("The map appears here as soon as the DM opens one.")}</span>
            </div>
          )}
        </main>

        <aside style={{ background: "var(--surface)", borderLeft: narrow ? "none" : "1px solid var(--line)", padding: 12, display: tablePanelVisible ? "flex" : "none", flexDirection: "column", gap: 16, minHeight: 0, overflow: "hidden" }}>
          <section>
            <label className="label" htmlFor="pname" style={{ display: "block", marginBottom: 6 }}>{tr("Your name")}</label>
            <input id="pname" className="input" value={playerName} onChange={(e) => setPlayerName(e.target.value)} placeholder={tr("So the DM knows who's who")} style={{ width: "100%" }} />
          </section>
          <section>
            <p className="label" style={{ marginBottom: 6 }}>{tr("At the table")} · {viewers.length}</p>
            {viewers.map((v, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 2px", fontSize: 13 }}>
                <span className="dot" style={{ background: v.is_dm ? "var(--dm)" : seats.find((x) => x.id === v.seat_id)?.color ?? "var(--faint)" }} />
                <span className="ellipsis" style={{ flex: 1 }}>{v.name}</span>
                {v.is_dm && <span className="badge badge-dm">{tr("DM")}</span>}
                {!v.is_dm && v.seat_id && v.seat_id === seatId && <span className="badge badge-ok">{tr("you")}</span>}
              </div>
            ))}
          </section>
          {myToken && (
            <section>
              <p className="label" style={{ marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                <span className="dot" style={{ background: claim?.color ?? "var(--ok)" }} /> {myToken.label || tr("Your character")}
              </p>
              <StatusEditor key={myToken.id} hp={myToken.hp} hpMax={myToken.hp_max} conditions={myToken.conditions ?? []} onChange={setMyStatus} compact />
            </section>
          )}
          <section style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
            <p className="label" style={{ marginBottom: 8 }}>{tr("Dice")}</p>
            <DicePanel
              rolls={rolls}
              me={playerName.trim() || claim?.name}
              storageKey={`gametable_dice_${token}_${claim?.seat_id ?? "guest"}`}
              onRoll={(f, v, label) => api.playerRoll(token, f, v, playerName.trim() || claim?.name || tr("Player"), label, claim?.claim_token)}
            />
          </section>
        </aside>
      </div>

      {initFor && (
        <InitiativeDialog
          name={myToken?.label || claim?.name || tr("You")}
          initial={(() => {
            try {
              return Number(window.localStorage.getItem(initKey)) || 0;
            } catch {
              return 0;
            }
          })()}
          onRoll={rollInitiative}
          onClose={() => setInitFor(false)}
        />
      )}

      {detail && (
        <Modal onClose={() => setDetail(null)} width={480}>
          <div className="modal-head">
            <h2>{detail.name}</h2>
            <button className="icon-btn" onClick={() => setDetail(null)} aria-label={tr("Close")}>✕</button>
          </div>
          {detail.display_image_path && (
             
            <img src={mediaUrl(detail.display_image_path) ?? ""} alt={detail.name} style={{ width: "100%", borderRadius: 10, marginTop: 12 }} />
          )}
          {detail.public_stats ? (
            <p style={{ whiteSpace: "pre-wrap", color: "#d4d5de", lineHeight: 1.6 }}>{detail.public_stats}</p>
          ) : (
            <p className="faint">{tr("The DM hasn't shared anything else about this one.")}</p>
          )}
        </Modal>
      )}

      {openCard && (
        <Modal onClose={() => setOpenCardId(null)} width={440}>
          <div className="modal-head">
            <span className="label">{KINDS[openCard.kind]?.icon} {KINDS[openCard.kind]?.label}</span>
            <button className="icon-btn" onClick={() => setOpenCardId(null)} aria-label={tr("Close")}>✕</button>
          </div>
          <div style={{ marginTop: 8 }}>
            <CardFace
              card={openCard}
              seats={seats}
              mySeat={mySeat}
              onRoll={(f, label) => {
                api
                  .playerRoll(token, f, "public", playerName.trim() || claim?.name || tr("Player"), label, claim?.claim_token)
                  .then((r) => toast(`🎲 ${label}: ${r.total}`, { kind: "ok" }))
                  .catch((err) => toast(friendlyError(err, tr("Couldn't roll.")), { kind: "error" }));
              }}
            />
          </div>
          <div className="card-actions">
            {openCard.location === "party" ? (
              claim ? (
                <button className="btn btn-primary btn-block" onClick={() => cardAction(openCard, "me")}>🎒 {tr("Take it into {0}'s pack", claim.name)}</button>
              ) : (
                <button className="btn btn-block" onClick={() => { setOpenCardId(null); setShowPicker(true); }}>{tr("Pick your character to take it")}</button>
              )
            ) : openCard.holder_seat_id === mySeat ? (
              <>
                <div style={{ display: "flex", gap: 6 }}>
                  <select className="input" value={giveTo} onChange={(e) => setGiveTo(e.target.value)} style={{ flex: 1, minWidth: 0 }} aria-label={tr("Give to")}>
                    <option value="">{tr("Give to…")}</option>
                    {seats.filter((x) => x.id !== mySeat).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                  <button className="btn btn-primary" disabled={!giveTo} onClick={() => cardAction(openCard, "seat", giveTo)}>{tr("Give")}</button>
                </div>
                <button className="btn btn-block" onClick={() => cardAction(openCard, "party")}>{tr("👥 Put it on the party table")}</button>
                {openCard.created_by_seat_id === mySeat ? (
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="btn" style={{ flex: 1 }} onClick={() => { setEditingCard({ card: openCard }); setOpenCardId(null); }}>{tr("Edit")}</button>
                    <button className="btn btn-danger" onClick={() => deletePlayerCard(openCard)}>{tr("Delete")}</button>
                  </div>
                ) : (
                  <button className="btn btn-ghost btn-block" onClick={() => cardAction(openCard, "dm")} title={tr("Used it up, sold it, lost it")}>{tr("↩ Hand it back to the DM")}</button>
                )}
              </>
            ) : null}
          </div>
        </Modal>
      )}

      {editingCard && (
        <CardEditor
          key={editingCard.card?.id ?? "new"}
          card={editingCard.card}
          mode="player"
          seats={seats}
          mySeat={mySeat}
          onSave={(d, img) => savePlayerCard(editingCard.card, d, img)}
          onDelete={editingCard.card ? () => deletePlayerCard(editingCard.card!) : undefined}
          onClose={() => setEditingCard(null)}
        />
      )}

      {showPicker && (
        <Modal onClose={() => setShowPicker(false)} width={540}>
          <div className="modal-head">
            <h2>{tr("Choose your character")}</h2>
            <button className="icon-btn" onClick={() => setShowPicker(false)} aria-label={tr("Close")}>✕</button>
          </div>
          <p className="muted small" style={{ margin: "6px 0 14px" }}>
            {tr("Welcome to")}{" "}<strong>{campaignName}</strong>. {tr("Pick the hero you're playing — you'll be able to move their token.")}
          </p>
          {!claim && (
            <>
              <label className="field-label" htmlFor="pickname" style={{ marginTop: 0 }}>{tr("Your name")}</label>
              <input id="pickname" autoFocus className="input" value={playerName} onChange={(e) => setPlayerName(e.target.value)} placeholder={tr("e.g. Sam")} style={{ width: "100%", marginBottom: 14 }} />
            </>
          )}
          <div style={{ display: "grid", gap: 8 }}>
            {seats.map((s) => {
              const mine = claim?.seat_id === s.id;
              const taken = s.claimed && !mine;
              return (
                <button
                  key={s.id}
                  onClick={() => (mine ? setShowPicker(false) : pickSeat(s))}
                  disabled={taken || (!!claim && !mine)}
                  className="row"
                  style={{
                    padding: "10px 12px",
                    border: `1px solid ${mine ? "rgba(110,231,168,.5)" : "var(--line)"}`,
                    background: mine ? "var(--ok-soft)" : "var(--surface-2)",
                    opacity: taken ? 0.5 : 1,
                    cursor: taken ? "not-allowed" : "pointer",
                  }}
                >
                  {s.token_image_path ? (
                     
                    <img src={mediaUrl(s.token_image_path) ?? ""} alt="" className="thumb" style={{ width: 46, height: 46, border: `2px solid ${s.color}` }} />
                  ) : (
                    <span className="thumb" style={{ width: 46, height: 46, background: s.color }} />
                  )}
                  <span style={{ flex: 1 }}>
                    <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{s.name}</span>
                    <span className="small" style={{ color: taken ? "var(--faint)" : mine ? "var(--ok)" : "var(--muted)" }}>
                      {mine ? tr("You're playing this character") : taken ? (s.claimed_by ? tr("Taken by {0}", s.claimed_by) : tr("Taken")) : tr("Available — click to play")}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="modal-foot">
            {claim ? (
              <button className="btn btn-danger" onClick={() => { setShowPicker(false); leaveSeat(); }}>{tr("Leave {0}", claim.name)}</button>
            ) : (
              <span className="faint small">{tr("You can also just watch.")}</span>
            )}
            <button className="btn" onClick={() => setShowPicker(false)}>{claim ? tr("Close") : tr("Just watch")}</button>
          </div>
        </Modal>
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

function InitiativeDialog({ name, initial, onRoll, onClose }: { name: string; initial: number; onRoll: (bonus: number) => void; onClose: () => void }) {
  const [bonus, setBonus] = useState(initial);
  const clamp = (n: number) => Math.max(-50, Math.min(50, Math.round(n) || 0));
  return (
    <Modal onClose={onClose} width={360}>
      <div className="modal-head">
        <h2>{tr("🎲 Initiative")}</h2>
        <button className="icon-btn" onClick={onClose} aria-label={tr("Close")}>✕</button>
      </div>
      <p className="small muted" style={{ margin: "6px 0 14px" }}>
        {name}{" "}{tr("rolls a d20 plus their initiative bonus. Everyone sees the roll, and you take your place in the order.")}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onRoll(clamp(bonus));
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "center" }}>
          <span style={{ fontSize: 22, fontWeight: 700 }}>d20</span>
          <button type="button" className="icon-btn" onClick={() => setBonus((b) => clamp(b - 1))} aria-label={tr("Lower bonus")}>−</button>
          <input className="input num" style={{ width: 70, fontSize: 18 }} type="number" value={bonus} autoFocus
            onChange={(e) => setBonus(clamp(Number(e.target.value)))} aria-label={tr("Initiative bonus")} />
          <button type="button" className="icon-btn" onClick={() => setBonus((b) => clamp(b + 1))} aria-label={tr("Raise bonus")}>+</button>
        </div>
        <button className="btn btn-primary btn-block" style={{ marginTop: 16 }}>{tr("Roll d20")}{bonus >= 0 ? "+" : "−"}{Math.abs(bonus)}</button>
      </form>
    </Modal>
  );
}
