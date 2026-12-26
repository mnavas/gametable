"use client";

import { useMemo, useState } from "react";
import { CONDITIONS, conditionGlyph, hpColor } from "../lib/conditions";
import { mediaUrl } from "../lib/api";
import type { CombatDM, CombatEntry, Seat, Token } from "../lib/types";

// ---------------------------------------------------------------- order ---

/** Highest first, no roll yet last, ties by bonus. Keeps the turn with whoever had it. */
export function sortCombat(state: CombatDM): CombatDM {
  const current = state.entries[state.turn]?.id;
  const entries = [...state.entries].sort(
    (a, b) => Number(a.init == null) - Number(b.init == null) || (b.init ?? 0) - (a.init ?? 0) || (b.bonus ?? 0) - (a.bonus ?? 0),
  );
  const turn = Math.max(0, entries.findIndex((e) => e.id === current));
  return { ...state, entries, turn };
}

/** Next (or previous) turn, skipping tokens that left the map; wraps into a new round. */
export function stepTurn(state: CombatDM, dir: 1 | -1): CombatDM {
  const n = state.entries.length;
  if (!n) return state;
  let { turn, round } = state;
  for (let i = 0; i < n; i++) {
    turn += dir;
    if (turn >= n) {
      turn = 0;
      round += 1;
    } else if (turn < 0) {
      if (round <= 1) return { ...state, turn: 0 };
      turn = n - 1;
      round -= 1;
    }
    if (!state.entries[turn].gone) break;
  }
  return { ...state, turn, round };
}

// ----------------------------------------------------------- turn strip ---

interface StripProps {
  round: number;
  entries: CombatEntry[];
  currentId: string | null;
  /** Player view: someone the DM keeps hidden is acting. */
  hiddenTurn?: boolean;
  tokens: Token[];
  tokenImage?: (t: Token) => string | null;
  /** Player view: your seat, to mark your character and offer the initiative roll. */
  mySeatId?: string | null;
  isDM?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onEdit?: () => void;
  onEnd?: () => void;
  onRollInitiative?: () => void;
  onPick?: (e: CombatEntry) => void;
}

export function TurnStrip(p: StripProps) {
  const byId = useMemo(() => new Map(p.tokens.map((t) => [t.id, t])), [p.tokens]);
  const needsRoll = !!p.mySeatId && p.entries.some((e) => e.owner_seat_id === p.mySeatId && e.init == null);
  const myTurn = !!p.mySeatId && p.entries.some((e) => e.id === p.currentId && e.owner_seat_id === p.mySeatId);
  return (
    <div className={`floating turn-strip ${myTurn ? "my-turn" : ""}`}>
      <div className="turn-round" title="Round">
        <span>⚔</span>
        <b>{p.round}</b>
      </div>
      <div className="turn-list">
        {p.hiddenTurn && (
          <span className="turn-chip current" title="Someone you can't see is acting">
            <span className="turn-av" style={{ background: "var(--dm)" }}>🎭</span>
            <span className="turn-name">The DM</span>
          </span>
        )}
        {p.entries.map((e) => {
          const t = e.token_id ? byId.get(e.token_id) : undefined;
          const img = t && p.tokenImage ? mediaUrl(p.tokenImage(t)) : null;
          const mine = !!p.mySeatId && e.owner_seat_id === p.mySeatId;
          const cls = ["turn-chip", e.id === p.currentId && "current", e.hidden && "hid", e.gone && "gone", mine && "mine", p.onPick && "pick"]
            .filter(Boolean)
            .join(" ");
          return (
            <button
              key={e.id}
              className={cls}
              onClick={() => p.onPick?.(e)}
              tabIndex={p.onPick ? 0 : -1}
              title={`${e.name}${e.init != null ? ` · initiative ${e.init}` : " · no roll yet"}${e.hidden ? " · hidden from players" : ""}${e.gone ? " · not on this map" : ""}`}
            >
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="turn-av" src={img} alt="" />
              ) : (
                <span className="turn-av" style={{ background: t?.color ?? "var(--surface-3)" }}>{e.name.slice(0, 1)}</span>
              )}
              <span className="turn-name">{e.name}</span>
              <span className="turn-init">{e.init ?? "–"}</span>
              {t?.hp != null && t.hp_max ? <span className="turn-hp" style={{ background: hpColor(t.hp, t.hp_max), width: `${Math.max(0, Math.min(1, t.hp / t.hp_max)) * 100}%` }} /> : null}
            </button>
          );
        })}
      </div>
      {p.isDM ? (
        <div className="turn-actions">
          <button className="icon-btn" title="Previous turn (Shift+N)" onClick={p.onPrev}>‹</button>
          <button className="btn btn-sm btn-primary" title="Next turn (N)" onClick={p.onNext}>Next <span className="kbd">N</span></button>
          <button className="icon-btn" title="Edit the order" onClick={p.onEdit}>✎</button>
          <button className="icon-btn" title="End the fight" onClick={p.onEnd}>✕</button>
        </div>
      ) : needsRoll && p.onRollInitiative ? (
        <div className="turn-actions">
          <button className="btn btn-sm btn-primary pulse" onClick={p.onRollInitiative}>🎲 Roll initiative</button>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------- setup (DM) ---

interface Row extends CombatEntry {
  on: boolean;
}

let rowSeq = 0;
const newId = () => `e${Date.now().toString(36)}${(rowSeq++).toString(36)}`;
const d20 = () => 1 + Math.floor(Math.random() * 20);

export function CombatSetup({
  tokens,
  seats,
  current,
  onSave,
  onClose,
}: {
  tokens: Token[];
  seats: Seat[];
  current: CombatDM | null;
  onSave: (s: CombatDM) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => {
    const have = new Map((current?.entries ?? []).filter((e) => e.token_id).map((e) => [e.token_id as string, e]));
    const fromTokens: Row[] = [...tokens]
      .sort((a, b) => Number(!a.owner_seat_id) - Number(!b.owner_seat_id) || a.label.localeCompare(b.label))
      .map((t) => {
        const e = have.get(t.id);
        return e
          ? { ...e, on: true }
          : { id: newId(), token_id: t.id, name: t.label || "Token", init: null, bonus: 0, hidden: !!t.hidden_from_players, owner_seat_id: t.owner_seat_id,
              // Starting out: the party and whatever players can see. Hidden monsters wait to be ticked.
              on: !current && (!!t.owner_seat_id || !t.hidden_from_players) };
      });
    const custom: Row[] = (current?.entries ?? []).filter((e) => !e.token_id).map((e) => ({ ...e, on: true }));
    return [...fromTokens, ...custom];
  });
  const set = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const seatName = (id?: string | null) => seats.find((s) => s.id === id)?.claimed_by || seats.find((s) => s.id === id)?.name;
  const chosen = rows.filter((r) => r.on);
  const waiting = chosen.filter((r) => r.owner_seat_id && r.init == null).length;

  function rollMonsters() {
    setRows((rs) => rs.map((r) => (r.on && !r.owner_seat_id ? { ...r, init: d20() + (r.bonus ?? 0) } : r)));
  }

  function save() {
    const entries: CombatEntry[] = chosen.map(({ on: _on, gone: _g, owner_seat_id: _o, ...e }) => e);
    const base: CombatDM = current ? { ...current, entries } : { round: 1, turn: 0, entries };
    if (current) {
      // Keep the turn with whoever had it (if they're still in).
      const cur = current.entries[current.turn]?.id;
      base.turn = Math.max(0, entries.findIndex((e) => e.id === cur));
    }
    onSave(current ? sortCombat(base) : { ...sortCombat(base), turn: 0 });
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: "min(640px, 100%)" }}>
        <div className="modal-head">
          <h2>{current ? "Edit the fight" : "⚔ Start a fight"}</h2>
          <button className="icon-btn" onClick={onClose} title="Close (Esc)">✕</button>
        </div>
        <p className="small muted" style={{ margin: "4px 0 14px" }}>
          Tick who's in. Type a number, or leave it blank and players roll their own from their screen.
          Hidden ones act without players seeing who.
        </p>
        <div className="combat-rows">
          <div className="combat-row head">
            <span />
            <span>Who</span>
            <span title="Added to a d20 when rolled">Bonus</span>
            <span>Initiative</span>
            <span title="Hidden from players">Hide</span>
          </div>
          {rows.map((r) => {
            const t = r.token_id ? tokens.find((x) => x.id === r.token_id) : undefined;
            return (
              <div key={r.id} className={`combat-row ${r.on ? "" : "off"}`}>
                <input type="checkbox" checked={r.on} onChange={(e) => set(r.id, { on: e.target.checked })} aria-label={`Include ${r.name}`} />
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <span className="turn-av" style={{ background: t?.color ?? "var(--surface-3)" }}>{r.name.slice(0, 1)}</span>
                  <input className="input input-sm" value={r.name} maxLength={120} onChange={(e) => set(r.id, { name: e.target.value })} />
                  {r.owner_seat_id && <span className="badge badge-ok" title="A player's character">{seatName(r.owner_seat_id) ?? "PC"}</span>}
                </div>
                <input className="input input-sm num" type="number" value={r.bonus ?? 0} min={-50} max={50}
                  onChange={(e) => set(r.id, { bonus: Math.max(-50, Math.min(50, Number(e.target.value) || 0)) })} />
                <div style={{ display: "flex", gap: 4 }}>
                  <input className="input input-sm num" type="number" placeholder={r.owner_seat_id ? "they roll" : "—"} value={r.init ?? ""}
                    onChange={(e) => set(r.id, { init: e.target.value === "" ? null : Math.max(-99, Math.min(999, Number(e.target.value))) })} />
                  <button className="icon-btn" title={`Roll d20${(r.bonus ?? 0) >= 0 ? "+" : ""}${r.bonus ?? 0}`} onClick={() => set(r.id, { init: d20() + (r.bonus ?? 0), on: true })}>🎲</button>
                </div>
                <input type="checkbox" checked={!!r.hidden} onChange={(e) => set(r.id, { hidden: e.target.checked })} aria-label={`Hide ${r.name} from players`} />
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
          <button className="btn btn-sm" onClick={rollMonsters}>🎲 Roll for everyone but the players</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setRows((rs) => [...rs, { id: newId(), token_id: null, name: "Lair action", init: 20, bonus: 0, hidden: false, on: true }])}>
            + Add a turn (lair, trap…)
          </button>
        </div>
        <div className="modal-foot">
          <span className="small faint">{waiting ? `${waiting} player${waiting > 1 ? "s" : ""} will roll their own` : `${chosen.length} in the fight`}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={!chosen.length} onClick={save}>{current ? "Save" : "Start the fight"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------------------- HP & conditions ---

export function StatusEditor({
  hp,
  hpMax,
  conditions,
  onChange,
  compact,
}: {
  hp: number | null | undefined;
  hpMax: number | null | undefined;
  conditions: string[];
  onChange: (patch: { hp?: number | null; hp_max?: number | null; conditions?: string[] }) => void;
  compact?: boolean;
}) {
  const [amount, setAmount] = useState("");
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState("");
  const cur = hp ?? null;
  const max = hpMax ?? null;

  function apply(sign: 1 | -1) {
    const n = Math.abs(parseInt(amount, 10));
    if (!n) return;
    const base = cur ?? max ?? 0;
    let next = base + sign * n;
    if (max != null && sign > 0) next = Math.min(max, next);
    onChange({ hp: next });
    setAmount("");
  }
  function toggle(name: string) {
    const has = conditions.some((c) => c.toLowerCase() === name.toLowerCase());
    onChange({ conditions: has ? conditions.filter((c) => c.toLowerCase() !== name.toLowerCase()) : [...conditions, name].slice(0, 16) });
  }
  const num = (v: string) => (v === "" ? null : Math.max(-9999, Math.min(99999, parseInt(v, 10) || 0)));

  return (
    <div className="status-ed">
      <div className="status-hp">
        <span className="faint small" style={{ width: 22 }}>HP</span>
        <input className="input input-sm num" aria-label="Hit points" type="number" placeholder="—" defaultValue={cur ?? ""} key={`h${cur}`}
          onBlur={(e) => num(e.target.value) !== cur && onChange({ hp: num(e.target.value) })}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        <span className="faint">/</span>
        <input className="input input-sm num" aria-label="Maximum hit points" type="number" placeholder="max" defaultValue={max ?? ""} key={`m${max}`}
          onBlur={(e) => {
            const m = num(e.target.value);
            if (m !== max) onChange(cur == null && m != null ? { hp_max: m, hp: m } : { hp_max: m });
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        {max ? <span className="hp-bar"><span style={{ width: `${Math.max(0, Math.min(1, (cur ?? 0) / max)) * 100}%`, background: hpColor(cur ?? 0, max) }} /></span> : null}
      </div>
      <div className="status-hp">
        <input className="input input-sm num" style={{ width: compact ? 52 : 60 }} placeholder="5" inputMode="numeric" value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
          onKeyDown={(e) => e.key === "Enter" && apply(-1)} aria-label="Amount" />
        <button className="btn btn-sm hp-dmg" disabled={!amount} onClick={() => apply(-1)} title="Take damage (Enter)">− Damage</button>
        <button className="btn btn-sm hp-heal" disabled={!amount} onClick={() => apply(1)}>+ Heal</button>
      </div>
      <div className="status-conds">
        {conditions.map((c) => (
          <button key={c} className="cond on" onClick={() => toggle(c)} title={`Remove ${c}`}>
            {conditionGlyph(c)} {c} <span className="faint">✕</span>
          </button>
        ))}
        <button className="chip" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>{adding ? "Done" : "+ Condition"}</button>
      </div>
      {adding && (
        <div className="status-pick">
          {CONDITIONS.filter((c) => !conditions.some((x) => x.toLowerCase() === c.name.toLowerCase())).map((c) => (
            <button key={c.name} className="cond" onClick={() => toggle(c.name)}>{c.glyph} {c.name}</button>
          ))}
          <form
            style={{ display: "flex", gap: 4, width: "100%", marginTop: 2 }}
            onSubmit={(e) => {
              e.preventDefault();
              const v = custom.trim().slice(0, 30);
              if (v) toggle(v);
              setCustom("");
            }}
          >
            <input className="input input-sm" placeholder="Something else…" value={custom} maxLength={30} onChange={(e) => setCustom(e.target.value)} />
            <button className="btn btn-sm" disabled={!custom.trim()}>Add</button>
          </form>
        </div>
      )}
    </div>
  );
}
