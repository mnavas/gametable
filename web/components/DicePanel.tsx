"use client";

import { useState } from "react";
import type { DiceRoll } from "../lib/types";

const QUICK = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"];

interface Props {
  rolls: DiceRoll[];
  onRoll: (formula: string, visibility: "public" | "private") => Promise<unknown>;
  /** Who "you" are in the log (highlights your own rolls). */
  me?: string;
  /** Text for the secret toggle's tooltip. */
  secretHint?: string;
}

/** Natural 20 / natural 1 on a single d20 gets a colour. */
function natural(r: DiceRoll): "crit" | "fumble" | null {
  const d = r.detail;
  if (!d?.rolls || d.rolls.length !== 1 || !/^\s*1?d20\b/i.test(r.formula)) return null;
  return d.rolls[0] === 20 ? "crit" : d.rolls[0] === 1 ? "fumble" : null;
}

export default function DicePanel({ rolls, onRoll, me, secretHint = "Secret roll — only you and the DM see it" }: Props) {
  const [formula, setFormula] = useState("1d20");
  const [secret, setSecret] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const roll = async (f: string) => {
    const clean = f.trim().replace(/\s+/g, "");
    if (!clean) return;
    setBusy(true);
    setError(null);
    try {
      await onRoll(clean, secret ? "private" : "public");
    } catch {
      setError(`Couldn't roll “${clean}”. Try something like 1d20+5 or 2d6.`);
    } finally {
      setBusy(false);
    }
  };

  const [latest, ...older] = rolls;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minHeight: 0, flex: 1 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {QUICK.map((d) => (
          <button key={d} className="btn btn-sm" style={{ padding: "5px 0" }} disabled={busy} onClick={() => roll(`1${d}`)} title={`Roll 1${d}`}>
            {d}
          </button>
        ))}
      </div>
      <form
        style={{ display: "flex", gap: 6 }}
        onSubmit={(e) => {
          e.preventDefault();
          roll(formula);
        }}
      >
        <input
          className="input"
          value={formula}
          onChange={(e) => setFormula(e.target.value)}
          placeholder="2d6+3"
          aria-label="Dice formula"
          style={{ flex: 1, width: 0 }}
        />
        <button
          type="button"
          className={`btn ${secret ? "active" : ""}`}
          onClick={() => setSecret((v) => !v)}
          title={secretHint}
          aria-pressed={secret}
          style={{ padding: "7px 9px" }}
        >
          {secret ? "🤫 Secret" : "🤫"}
        </button>
        <button className="btn btn-primary" disabled={busy}>
          Roll
        </button>
      </form>
      {error && <div className="small" style={{ color: "#ffb4b4" }}>{error}</div>}

      {latest ? (
        <RollCard r={latest} big mine={!!me && latest.roller_name === me} />
      ) : (
        <div className="faint small" style={{ padding: "6px 2px" }}>
          No rolls yet — click a die to roll it.
        </div>
      )}
      <div style={{ overflowY: "auto", minHeight: 0 }}>
        {older.map((r) => (
          <RollCard key={r.id} r={r} mine={!!me && r.roller_name === me} />
        ))}
      </div>
    </div>
  );
}

function RollCard({ r, big, mine }: { r: DiceRoll; big?: boolean; mine?: boolean }) {
  const nat = natural(r);
  const totalColor = nat === "crit" ? "var(--ok)" : nat === "fumble" ? "var(--danger)" : "var(--text)";
  const dice = r.detail?.rolls ?? [];
  const mod = r.detail?.modifier ?? 0;
  return (
    <div
      style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: big ? "10px 12px" : "6px 4px",
        borderRadius: big ? 10 : 0,
        background: big ? "var(--surface-2)" : "transparent",
        border: big ? "1px solid var(--line)" : "none",
        borderBottom: big ? undefined : "1px solid var(--line)",
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="ellipsis" style={{ fontSize: big ? 13.5 : 12.5 }}>
          <strong style={{ color: mine ? "var(--accent-text)" : undefined }}>{r.roller_name}</strong>{" "}
          <span className="muted">{r.formula}</span>
          {r.visibility === "private" && <span className="badge" style={{ marginLeft: 6 }} title="Secret roll">🤫 secret</span>}
        </div>
        <div className="faint" style={{ fontSize: 11.5 }}>
          [{dice.join(", ")}]{mod ? ` ${mod > 0 ? "+" : "−"} ${Math.abs(mod)}` : ""}
          {nat === "crit" && <span style={{ color: "var(--ok)", fontWeight: 700 }}> · natural 20!</span>}
          {nat === "fumble" && <span style={{ color: "var(--danger)", fontWeight: 700 }}> · natural 1</span>}
        </div>
      </div>
      <div style={{ fontSize: big ? 28 : 16, fontWeight: 800, color: totalColor, fontVariantNumeric: "tabular-nums" }}>{r.total}</div>
    </div>
  );
}
