"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { mediaUrl } from "../lib/api";
import type { Card, CardEvent, CardField, CardKind, CardLocation, Seat } from "../lib/types";
import { Modal } from "./ui";
import { tr } from "../lib/i18n";

/* ------------------------------------------------------------------ kinds */

export const KINDS: Record<CardKind, { icon: string; label: string; color: string; hint: string; fields: [string, boolean][] }> = {
  item: {
    icon: "🎁", label: tr("Item"), color: "#e0a458", hint: tr("Gear, loot, treasure"),
    fields: [[tr("Weight"), false], [tr("Damage"), false], [tr("Rarity"), false], [tr("Sells for"), true]],
  },
  quest: {
    icon: "📜", label: tr("Quest"), color: "#4fbf8a", hint: tr("A job, a promise, a goal"),
    fields: [[tr("Given by"), false], [tr("Reward"), false], [tr("Where"), false], [tr("The truth"), true]],
  },
  spell: {
    icon: "✨", label: tr("Spell"), color: "#a78bfa", hint: tr("Spells, abilities, feats"),
    fields: [[tr("Level"), false], [tr("Casting time"), false], [tr("Range"), false], [tr("Duration"), false], [tr("Damage"), false]],
  },
  clue: {
    icon: "🔍", label: tr("Clue"), color: "#60a5fa", hint: tr("A letter, a rumour, a lead"),
    fields: [[tr("Found at"), false], [tr("Points to"), true]],
  },
  other: {
    icon: "🃏", label: tr("Other"), color: "#a1a1b5", hint: tr("Anything else"),
    fields: [["", false]],
  },
};
export const KIND_ORDER: CardKind[] = ["item", "quest", "spell", "clue", "other"];

const GLYPHS: [RegExp, string][] = [
  [/potion|elixir|vial|flask|tonic|draught|poci[oó]n/i, "🧪"],
  [/\brings?\b|anillo/i, "💍"],
  [/sword|blade|dagger|knife|rapier|scimitar|espada|daga/i, "🗡"],
  [/\baxes?\b|hacha/i, "🪓"],
  [/mace|hammer|club|maul|flail|maza|martillo/i, "🔨"],
  [/\bbows?\b|longbow|shortbow|arrow|crossbow|\barco\b|flecha/i, "🏹"],
  [/shield|escudo/i, "🛡"],
  [/armou?r|mail|plate|helm|armadura/i, "🪖"],
  [/staff|wand|\brods?\b|bast[oó]n|varita/i, "🪄"],
  [/scroll|letter|\bmaps?\b|\bnotes?\b|\bpages?\b|pergamino|\bcarta\b|\bmapa\b/i, "📜"],
  [/book|tome|journal|libro/i, "📕"],
  [/\bkeys?\b|llave/i, "🗝"],
  [/coin|gold|\bgp\b|pouch|purse|treasure|moneda|\boro\b|bolsa/i, "💰"],
  [/\bgems?\b|jewel|ruby|emerald|diamond|sapphire|gema|joya/i, "💎"],
  [/amulet|necklace|symbol|charm|talisman|pendant|amuleto|collar/i, "📿"],
  [/food|ration|bread|meat|apple|comida|\bpan\b/i, "🍞"],
  [/torch|lantern|candle|antorcha|linterna|vela/i, "🕯"],
  [/\brope\b|cuerda/i, "🪢"],
  [/fire|flame|burn|fuego|llama/i, "🔥"],
  [/\bice\b|frost|\bcold\b|hielo|fr[ií]o/i, "❄"],
  [/lightning|thunder|shock|rayo|trueno/i, "⚡"],
  [/heal|cure|cura|sanar/i, "💚"],
];

/** The picture on a card without art: from its name (a potion gets a flask), else its kind. */
export function glyphFor(card: Pick<Card, "kind" | "title">): string {
  if (card.kind === "item" || card.kind === "spell") {
    for (const [re, g] of GLYPHS) if (re.test(card.title)) return g;
  }
  return KINDS[card.kind]?.icon ?? KINDS.other.icon;
}

export function seatName(seats: Seat[], id: string | null | undefined): string {
  return seats.find((s) => s.id === id)?.name ?? tr("Someone");
}

/** Where a card is, said plainly: "Your deck", "Party table", "Pip's pack". */
export function placeLabel(card: Pick<Card, "location" | "holder_seat_id">, seats: Seat[], opts: { dm: boolean; mySeat?: string | null }): string {
  if (card.location === "dm") return opts.dm ? tr("Your deck") : tr("With the DM");
  if (card.location === "party") return tr("Party table");
  if (opts.mySeat && card.holder_seat_id === opts.mySeat) return tr("Your pack");
  return card.holder_seat_id ? tr("{0}'s pack", seatName(seats, card.holder_seat_id)) : tr("Nobody's pack");
}

function placeIcon(location: CardLocation): string {
  return location === "dm" ? "🔒" : location === "party" ? "👥" : "🎒";
}

/* ------------------------------------------------------------------- face */

interface FaceProps {
  card: Card;
  seats: Seat[];
  /** The DM's own view: secret rows and DM notes shown, marked 🔒. */
  showSecrets?: boolean;
  compact?: boolean;
  mySeat?: string | null;
  dm?: boolean;
  onClick?: () => void;
  /** A small ribbon in the corner, e.g. "new". */
  ribbon?: string | null;
  /** Art to show instead of the card's own (an image not uploaded yet). */
  imageSrc?: string | null;
  /** Turns dice in the text ("2d6+3") into buttons that roll them. Full-size cards only. */
  onRoll?: (formula: string, label: string) => void;
}

const DICE_RE = /\b(\d{0,2}d(?:4|6|8|10|12|20|100)(?:\s*[+\-−]\s*\d{1,3})?)\b/gi;

/** Text with every dice formula as a little roll button. */
function DiceText({ text, label, onRoll }: { text: string; label: string; onRoll?: (formula: string, label: string) => void }) {
  if (!onRoll) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(DICE_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    const formula = m[1].replace(/−/g, "-").replace(/\s+/g, "").toLowerCase();
    out.push(
      <button key={i} type="button" className="dice-chip" title={tr("Roll {0} — everyone sees it", formula)}
        onClick={(e) => { e.stopPropagation(); onRoll(formula.startsWith("d") ? `1${formula}` : formula, label); }}>
        🎲 {m[1]}
      </button>,
    );
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

export function CardFace({ card, seats, showSecrets = false, compact = false, mySeat, dm = false, onClick, ribbon, imageSrc, onRoll }: FaceProps) {
  const roll = compact || onClick ? undefined : onRoll;
  const art = imageSrc !== undefined ? imageSrc : card.image_path ? mediaUrl(card.image_path) : null;
  const k = KINDS[card.kind] ?? KINDS.other;
  const fields = card.fields.filter((f) => (showSecrets || !f.secret) && (f.label.trim() || f.value.trim()));
  const shown = compact ? fields.slice(0, 3) : fields;
  const madeBy = card.created_by_seat_id ? seatName(seats, card.created_by_seat_id) : null;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      className={`gc ${compact ? "gc-compact" : ""} ${onClick ? "gc-click" : ""}`}
      style={{ ["--k" as string]: k.color }}
      onClick={onClick}
      title={onClick ? tr("{0} — open", card.title) : undefined}
    >
      {ribbon && <span className="gc-ribbon">{ribbon}</span>}
      <div className={`gc-art ${art ? "" : "gc-art-empty"}`}>
        {art ? (
           
          <img src={art} alt="" draggable={false} />
        ) : (
          <span className="gc-glyph" aria-hidden>{glyphFor(card)}</span>
        )}
        <span className="gc-kind">{k.icon} {k.label}</span>
      </div>
      <div className="gc-body">
        <div className="gc-title">{card.title}</div>
        {card.tagline && <div className="gc-tag">{card.tagline}</div>}
        {card.body && <div className={`gc-text ${compact ? "gc-clamp" : ""}`}><DiceText text={card.body} label={card.title} onRoll={roll} /></div>}
        {shown.length > 0 && (
          <dl className="gc-fields">
            {shown.map((f, i) => (
              <div key={i} className={`gc-field ${f.secret ? "gc-secret" : ""}`} title={f.secret ? tr("Only you see this") : undefined}>
                <dt>{f.secret && "🔒 "}{f.label || "—"}</dt>
                <dd>{f.value ? <DiceText text={f.value} label={f.label ? `${card.title} · ${f.label}` : card.title} onRoll={roll} /> : "—"}</dd>
              </div>
            ))}
            {compact && fields.length > shown.length && <div className="gc-more">+{fields.length - shown.length}{" "}{tr("more")}</div>}
          </dl>
        )}
        {showSecrets && !compact && card.dm_notes?.trim() && (
          <div className="gc-dmnote"><b>{tr("🔒 DM notes")}</b>{card.dm_notes}</div>
        )}
        <div className="gc-foot">
          <span className={`gc-place gc-place-${card.location}`}>{placeIcon(card.location)} {placeLabel(card, seats, { dm, mySeat })}</span>
          {madeBy && <span className="gc-by">{tr("by {0}", madeBy)}</span>}
        </div>
      </div>
    </Tag>
  );
}

/* ----------------------------------------------------------------- editor */

export interface CardDraft {
  kind: CardKind;
  title: string;
  tagline: string;
  body: string;
  fields: CardField[];
  dm_notes: string;
  location: CardLocation;
  holder_seat_id: string | null;
}

export function draftOf(card: Card | null, kind: CardKind = "item"): CardDraft {
  return card
    ? {
        kind: card.kind, title: card.title, tagline: card.tagline, body: card.body,
        fields: card.fields.map((f) => ({ ...f })), dm_notes: card.dm_notes ?? "",
        location: card.location, holder_seat_id: card.holder_seat_id,
      }
    : { kind, title: "", tagline: "", body: "", fields: [], dm_notes: "", location: "dm", holder_seat_id: null };
}

interface EditorProps {
  /** null: a new card. */
  card: Card | null;
  mode: "dm" | "player";
  seats: Seat[];
  mySeat?: string | null;
  initialKind?: CardKind;
  onSave: (draft: CardDraft, image: File | null | "clear") => Promise<void>;
  onDelete?: () => void;
  onDuplicate?: () => void;
  onClose: () => void;
  /** Dice in the preview roll for real. */
  onRoll?: (formula: string, label: string) => void;
}

/** Make or change a card. The DM sees a live preview of exactly what players get. */
export function CardEditor({ card, mode, seats, mySeat, initialKind, onSave, onDelete, onDuplicate, onClose, onRoll }: EditorProps) {
  const isDM = mode === "dm";
  const start = useMemo(() => {
    const d = draftOf(card, initialKind ?? (isDM ? "item" : "spell"));
    // a player's new card goes into their own pack
    return !card && !isDM ? { ...d, location: "seat" as const, holder_seat_id: mySeat ?? null } : d;
  }, [card, initialKind, isDM, mySeat]);
  const [d, setD] = useState<CardDraft>(start);
  const [image, setImage] = useState<File | null | "clear">(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [asPlayer, setAsPlayer] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const k = KINDS[d.kind];

  useEffect(() => {
    if (!(image instanceof File)) { setPreview(null); return; }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const set = (patch: Partial<CardDraft>) => setD((p) => ({ ...p, ...patch }));
  const setField = (i: number, patch: Partial<CardField>) => set({ fields: d.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const dirty = JSON.stringify(d) !== JSON.stringify(start) || image !== null;
  const usedLabels = new Set(d.fields.map((f) => f.label.trim().toLowerCase()));
  const suggestions = k.fields.filter(([l]) => l && !usedLabels.has(l.toLowerCase()));

  const save = async () => {
    if (!d.title.trim()) return;
    setSaving(true);
    try {
      await onSave({ ...d, title: d.title.trim(), fields: d.fields.filter((f) => f.label.trim() || f.value.trim()) }, image);
    } finally {
      setSaving(false);
    }
  };

  const shownImage = image === "clear" ? null : preview ?? card?.image_path ?? null;
  const previewCard: Card = {
    id: card?.id ?? "new", kind: d.kind, title: d.title || tr("Untitled card"), tagline: d.tagline, body: d.body,
    fields: d.fields, dm_notes: d.dm_notes, image_path: null, location: d.location, holder_seat_id: d.holder_seat_id,
    created_by_seat_id: card?.created_by_seat_id ?? (isDM ? null : mySeat ?? null), updated_at: "",
  };
  const secretCount = d.fields.filter((f) => f.secret && (f.label.trim() || f.value.trim())).length + (d.dm_notes.trim() ? 1 : 0);

  return (
    <Modal onClose={onClose} dirty={dirty} width={isDM ? 900 : 760}>
      <div onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save(); }}>
        <div className="modal-head">
          <h2>{card ? tr("Edit card") : isDM ? tr("New card") : tr("New card for your pack")}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={tr("Close")}>✕</button>
        </div>

        <div className="ce">
          <div className="ce-form">
            <div className="ce-kinds" role="radiogroup" aria-label={tr("Kind of card")}>
              {KIND_ORDER.map((key) => (
                <button key={key} role="radio" aria-checked={d.kind === key} className={`ce-kind ${d.kind === key ? "on" : ""}`}
                  style={{ ["--k" as string]: KINDS[key].color }} onClick={() => set({ kind: key })} title={KINDS[key].hint}>
                  <span>{KINDS[key].icon}</span>{KINDS[key].label}
                </button>
              ))}
            </div>

            <input autoFocus={!card} className="input input-lg" value={d.title} onChange={(e) => set({ title: e.target.value })}
              placeholder={d.kind === "spell" ? tr("Magic missile") : d.kind === "quest" ? tr("Find the lost shrine") : d.kind === "clue" ? tr("A torn letter") : tr("Potion of healing")}
              style={{ width: "100%", fontWeight: 650, fontSize: 17 }} aria-label={tr("Title")} />
            <input className="input" value={d.tagline} onChange={(e) => set({ tagline: e.target.value })}
              placeholder={d.kind === "spell" ? tr("1st-level evocation") : d.kind === "item" ? tr("Potion · common") : tr("A short line under the title (optional)")}
              style={{ width: "100%", marginTop: 8 }} aria-label={tr("Tagline")} />
            <textarea className="textarea" rows={4} value={d.body} onChange={(e) => set({ body: e.target.value })}
              placeholder={isDM ? tr("What the players read on the card.") : tr("What it does, in your own words.")} style={{ marginTop: 8 }} aria-label={tr("Description")} />

            <div className="ce-sec">
              <span className="label">{tr("Details")}</span>
              {isDM && <span className="faint small">{tr("🔒 hides a detail from players: a selling price, a curse…")}</span>}
            </div>
            {d.fields.map((f, i) => (
              <div key={i} className={`ce-row ${f.secret ? "secret" : ""}`}>
                <input className="input" value={f.label} onChange={(e) => setField(i, { label: e.target.value })} placeholder={tr("Label")} aria-label={tr("Detail label")} style={{ width: "38%" }} />
                <input className="input" value={f.value} onChange={(e) => setField(i, { value: e.target.value })} placeholder={tr("Value")} aria-label={tr("Detail value")} style={{ flex: 1, minWidth: 0 }} />
                {isDM && (
                  <button className={`icon-btn ce-lock ${f.secret ? "on" : ""}`} onClick={() => setField(i, { secret: !f.secret })}
                    title={f.secret ? tr("Secret: only you see it. Click to show players") : tr("Players see it. Click to keep it secret")} aria-pressed={f.secret}>
                    {f.secret ? "🔒" : "👁"}
                  </button>
                )}
                <button className="icon-btn" onClick={() => set({ fields: d.fields.filter((_, j) => j !== i) })} title={tr("Remove this detail")} aria-label={tr("Remove")}>✕</button>
              </div>
            ))}
            <div className="ce-add">
              {suggestions.map(([label, secret]) => (
                <button key={label} className="chip" onClick={() => set({ fields: [...d.fields, { label, value: "", secret: isDM && secret }] })}>
                  ＋ {label}{isDM && secret ? " 🔒" : ""}
                </button>
              ))}
              <button className="chip" onClick={() => set({ fields: [...d.fields, { label: "", value: "", secret: false }] })}>{tr("＋ Detail")}</button>
            </div>

            {isDM && (
              <>
                <div className="ce-sec"><span className="label">{tr("🔒 DM notes")}</span><span className="faint small">{tr("Only you. Never shown to players.")}</span></div>
                <textarea className="textarea ce-dm" rows={2} value={d.dm_notes} onChange={(e) => set({ dm_notes: e.target.value })}
                  placeholder={tr("The shopkeeper pays half. It's cursed: −2 to saves while attuned.")} />

                <div className="ce-sec"><span className="label">{tr("Where is it?")}</span></div>
                <div className="ce-where">
                  <button className={`ce-place ${d.location === "dm" ? "on" : ""}`} onClick={() => set({ location: "dm", holder_seat_id: null })}>
                    <b>{tr("🔒 Your deck")}</b><span>{tr("Only you see it")}</span>
                  </button>
                  <button className={`ce-place ${d.location === "party" ? "on" : ""}`} onClick={() => set({ location: "party", holder_seat_id: null })}>
                    <b>{tr("👥 Party table")}</b><span>{tr("Every player sees it and can take it")}</span>
                  </button>
                  <label className={`ce-place ${d.location === "seat" ? "on" : ""}`}>
                    <b>{tr("🎒 Give to")}</b>
                    <select className="input" value={d.location === "seat" ? d.holder_seat_id ?? "" : ""} disabled={!seats.length}
                      onChange={(e) => set(e.target.value ? { location: "seat", holder_seat_id: e.target.value } : { location: "dm", holder_seat_id: null })}>
                      <option value="">{seats.length ? tr("a character…") : tr("No characters yet")}</option>
                      {seats.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </label>
                </div>
              </>
            )}
          </div>

          <div className="ce-side">
            <div className="ce-preview-head">
              {isDM ? (
                <div className="tabs" style={{ width: "100%" }}>
                  <button className={`tab ${!asPlayer ? "active" : ""}`} onClick={() => setAsPlayer(false)} style={!asPlayer ? { color: "var(--dm)" } : undefined}>{tr("As you see it")}</button>
                  <button className={`tab ${asPlayer ? "active" : ""}`} onClick={() => setAsPlayer(true)} style={asPlayer ? { color: "var(--ok)" } : undefined}>{tr("As players see it")}</button>
                </div>
              ) : <span className="label">{tr("Preview")}</span>}
            </div>
            <div className="ce-preview">
              <CardFace card={previewCard} seats={seats} showSecrets={isDM && !asPlayer} dm={isDM && !asPlayer} mySeat={mySeat} onRoll={card ? onRoll : undefined}
                imageSrc={shownImage ? (shownImage.startsWith("blob:") ? shownImage : mediaUrl(shownImage)) : null} />
            </div>
            {isDM && asPlayer && secretCount > 0 && (
              <p className="small" style={{ color: "var(--ok)", margin: "8px 2px 0" }}>{secretCount === 1 ? tr("1 secret part stays with you.") : tr("{0} secret parts stay with you.", secretCount)}</p>
            )}
            <div className="ce-art-btns">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
                onChange={(e) => { const f = e.target.files?.[0]; if (f) setImage(f); e.target.value = ""; }} />
              <button className="btn btn-sm" onClick={() => fileRef.current?.click()}>🖼 {shownImage ? tr("Change art") : tr("Add art")}</button>
              {shownImage && <button className="btn btn-sm btn-ghost" onClick={() => setImage(image instanceof File && card?.image_path ? null : "clear")}>{tr("Remove art")}</button>}
            </div>
          </div>
        </div>

        <div className="modal-foot">
          <div style={{ display: "flex", gap: 8 }}>
            {onDelete && <button className="btn btn-danger" onClick={onDelete} title={tr("Delete (you can undo)")}>{tr("Delete")}</button>}
            {onDuplicate && <button className="btn btn-ghost" onClick={onDuplicate} title={tr("Another copy in your deck, e.g. a second potion")}>{tr("Duplicate")}</button>}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className="faint small">{dirty ? tr("Unsaved changes") : ""}</span>
            <button className="btn" onClick={onClose}>{tr("Cancel")}</button>
            <button className="btn btn-primary" onClick={save} disabled={saving || !d.title.trim()} title={tr("Save (Ctrl+Enter)")}>
              {saving ? tr("Saving…") : card ? tr("Save") : tr("Make card")} <span className="kbd">{tr("Ctrl ↵")}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------- what happened */

/** A toast line for a card event, or null when this viewer needn't hear about it. */
export function cardEventText(ev: CardEvent, seats: Seat[], viewer: { dm: boolean; mySeat?: string | null }): string | null {
  const by = ev.by_seat_id ? seatName(seats, ev.by_seat_id) : tr("The DM");
  if (viewer.dm ? !ev.by_seat_id : ev.by_seat_id && ev.by_seat_id === viewer.mySeat) return null; // your own doing
  const t = `“${ev.title}”`;
  const to = ev.to, from = ev.from;
  if (ev.action === "new") {
    if (viewer.dm) return tr("{0} made a card · {1}", by, t);
    if (to?.location === "party") return tr("New on the party table · {0}", t);
    if (to?.location === "seat" && to.seat_id === viewer.mySeat) return tr("{0} gave you {1}", by, t);
    return null;
  }
  if (ev.action === "move" && to) {
    if (to.location === "seat" && from?.location === "party") return to.seat_id === viewer.mySeat ? tr("{0} gave you {1}", by, t) : tr("{0} took {1}", seatName(seats, to.seat_id), t);
    if (to.location === "seat") return to.seat_id === viewer.mySeat ? tr("{0} gave you {1}", by, t) : tr("{0} gave {1} to {2}", by, t, seatName(seats, to.seat_id));
    if (to.location === "party") return tr("{0} put {1} on the party table", by, t);
    if (to.location === "dm") return viewer.dm ? tr("{0} handed back {1}", by, t) : from?.seat_id === viewer.mySeat ? tr("The DM took back {0}", t) : tr("{0} left the table", t);
  }
  if (ev.action === "delete" && !viewer.dm && from?.seat_id === viewer.mySeat) return tr("{0} is gone from your pack", t);
  return null;
}
