"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DiceRoll } from "../lib/types";
import DieIcon from "./DieIcon";
import { useUI } from "./ui";
import { tr } from "../lib/i18n";

const DICE = [4, 6, 8, 10, 12, 20, 100];

/** Colour per die size, so a d8 always looks like a d8 — in the tray, the log and saved rolls. */
const DIE_COLOR: Record<number, string> = {
  4: "#f59e8b",
  6: "#f0c060",
  8: "#6ee7a8",
  10: "#67d4f0",
  12: "#a5a7ff",
  20: "#e7a0f5",
  100: "#c8c8d8",
};
const dieColor = (sides: number) => DIE_COLOR[sides] ?? "var(--muted)";

export interface SavedRoll {
  name: string;
  formula: string;
}

interface Props {
  rolls: DiceRoll[];
  onRoll: (formula: string, visibility: "public" | "private", label?: string) => Promise<unknown>;
  /** Who "you" are in the log (highlights your own rolls). */
  me?: string;
  /** Text for the secret toggle's tooltip. Leave out to hide the toggle (players). */
  secretHint?: string;
  /** Where saved rolls live in this browser (one list per campaign / character). */
  storageKey: string;
}

// ------------------------------------------------------------ formula model ---

interface Group {
  count: number;
  sides: number;
  sign: 1 | -1;
}
interface Parsed {
  groups: Group[];
  mod: number;
}

/** Parse "2d20 + 1d6 - 2" into dice groups and a flat bonus. null if it isn't a formula. */
export function parseFormula(text: string): Parsed | null {
  const t = text.trim().replace(/\s*([+-])\s*/g, "$1");
  if (!t) return { groups: [], mod: 0 };
  if (/\s/.test(t)) return null;
  const re = /([+-]?)(?:(\d*)d(\d+|%)|(\d+))/giy;
  const out: Parsed = { groups: [], mod: 0 };
  let pos = 0;
  let n = 0;
  while (pos < t.length) {
    re.lastIndex = pos;
    const m = re.exec(t);
    if (!m || (n > 0 && !m[1])) return null;
    const sign: 1 | -1 = m[1] === "-" ? -1 : 1;
    if (m[3]) {
      const count = m[2] ? parseInt(m[2], 10) : 1;
      const sides = m[3] === "%" ? 100 : parseInt(m[3], 10);
      const same = out.groups.find((g) => g.sides === sides && g.sign === sign);
      if (same) same.count += count;
      else out.groups.push({ count, sides, sign });
    } else {
      out.mod += sign * parseInt(m[4], 10);
    }
    pos = re.lastIndex;
    n++;
  }
  return out;
}

export function buildFormula({ groups, mod }: Parsed): string {
  const parts: string[] = [];
  groups.forEach((g, i) => {
    const term = `${g.count}d${g.sides}`;
    parts.push(i === 0 ? (g.sign < 0 ? `-${term}` : term) : `${g.sign < 0 ? "-" : "+"} ${term}`);
  });
  if (mod) parts.push(parts.length ? `${mod < 0 ? "-" : "+"} ${Math.abs(mod)}` : String(mod));
  return parts.join(" ");
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");

// ------------------------------------------------------------ saved rolls ---

function loadSaved(key: string): SavedRoll[] {
  try {
    const raw = window.localStorage.getItem(key);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((s) => s && typeof s.name === "string" && typeof s.formula === "string") : [];
  } catch {
    return [];
  }
}

// ------------------------------------------------------------------ panel ---

export default function DicePanel({ rolls, onRoll, me, storageKey, secretHint }: Props) {
  const { toast } = useUI();
  const [formula, setFormula] = useState("");
  const [label, setLabel] = useState<string | null>(null); // name of the saved roll loaded into the builder
  const [secret, setSecret] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SavedRoll[]>([]);
  const [naming, setNaming] = useState<string | null>(null); // name being typed when saving
  const [modDraft, setModDraft] = useState<string | null>(null); // bonus cell while it is being edited
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => setSaved(loadSaved(storageKey)), [storageKey]);
  const persist = (list: SavedRoll[]) => {
    setSaved(list);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(list));
    } catch {
      /* storage full or blocked: the list still works for this visit */
    }
  };

  const parsed = useMemo(() => parseFormula(formula), [formula]);
  const hasDice = !!parsed && parsed.groups.length > 0;
  const activeSaved = label ? saved.find((s) => s.name === label) : undefined;
  // A loaded saved roll keeps its name only while its formula is unchanged.
  const rollLabel = activeSaved && parseFormula(activeSaved.formula) && buildFormula(parseFormula(activeSaved.formula)!) === (parsed ? buildFormula(parsed) : "") ? activeSaved.name : undefined;

  const edit = (next: string) => {
    setFormula(next);
    setError(null);
  };

  const countOf = (sides: number) => parsed?.groups.filter((g) => g.sides === sides && g.sign > 0).reduce((a, g) => a + g.count, 0) ?? 0;

  const changeDie = (sides: number, delta: number) => {
    if (!parsed) {
      if (delta > 0) edit(`${formula.trim()} + 1d${sides}`);
      return;
    }
    const groups = parsed.groups.map((g) => ({ ...g }));
    const g = groups.find((x) => x.sides === sides && x.sign > 0);
    if (g) g.count = Math.min(100, g.count + delta);
    else if (delta > 0) groups.push({ count: 1, sides, sign: 1 });
    edit(buildFormula({ groups: groups.filter((x) => x.count > 0), mod: parsed.mod }));
  };

  const removeGroup = (i: number) => {
    if (!parsed) return;
    edit(buildFormula({ groups: parsed.groups.filter((_, j) => j !== i), mod: parsed.mod }));
  };

  const setMod = (mod: number) => {
    const base = parsed ?? { groups: [], mod: 0 };
    edit(buildFormula({ groups: base.groups, mod: Math.max(-999, Math.min(999, mod)) }));
  };

  const doRoll = async (f: string, name?: string) => {
    const p = parseFormula(f);
    if (!p || !p.groups.length) {
      setError(p ? tr("Add at least one die — click a die above.") : tr("“{0}” isn't a dice formula. Try 1d20 + 5 or 2d6 + 1d4.", f));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onRoll(buildFormula(p).replace(/\s+/g, ""), secret && secretHint ? "private" : "public", name);
    } catch {
      setError(tr("Couldn't roll “{0}”. Try something like 1d20 + 5 or 2d6.", f));
    } finally {
      setBusy(false);
    }
  };

  const loadSavedRoll = (s: SavedRoll) => {
    edit(s.formula);
    setLabel(s.name);
  };

  const startSave = () => {
    setNaming(rollLabel ?? label ?? "");
    setTimeout(() => nameRef.current?.select(), 0);
  };

  const commitSave = () => {
    const name = (naming ?? "").trim().slice(0, 60);
    if (!name || !hasDice) return;
    const clean = buildFormula(parsed!);
    const exists = saved.some((s) => s.name.toLowerCase() === name.toLowerCase());
    persist(exists ? saved.map((s) => (s.name.toLowerCase() === name.toLowerCase() ? { name, formula: clean } : s)) : [...saved, { name, formula: clean }]);
    setLabel(name);
    setFormula(clean);
    setNaming(null);
    toast(exists ? tr("Updated “{0}”", name) : tr("Saved “{0}”", name));
  };

  const removeSaved = (s: SavedRoll) => {
    const before = saved;
    persist(saved.filter((x) => x !== s));
    if (label === s.name) setLabel(null);
    toast(tr("Removed “{0}”", s.name), { action: { label: tr("Undo"), run: () => persist(before) } });
  };

  const [latest, ...older] = rolls;
  const mod = parsed?.mod ?? 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minHeight: 0, flex: 1 }}>
      {/* ---------- saved rolls */}
      {saved.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {saved.map((s) => {
            const p = parseFormula(s.formula);
            const active = rollLabel === s.name;
            return (
              <div key={s.name} className="saved-roll" data-active={active || undefined}>
                <button className="saved-roll-main" onClick={() => loadSavedRoll(s)} title={tr("Load “{0}” into the builder", s.name)}>
                  <span style={{ display: "flex", gap: 2 }}>
                    {(p?.groups ?? []).slice(0, 3).map((g, i) => (
                      <span key={i} style={{ color: dieColor(g.sides), display: "flex" }}>
                        <DieIcon sides={g.sides} size={16} filled />
                      </span>
                    ))}
                  </span>
                  <span className="ellipsis" style={{ fontWeight: 600, flex: 1, minWidth: 0, textAlign: "left" }}>{s.name}</span>
                  <span className="faint ellipsis" style={{ fontSize: 11.5, maxWidth: "45%" }}>{s.formula}</span>
                </button>
                <button className="icon-btn saved-roll-go" onClick={() => doRoll(s.formula, s.name)} disabled={busy} title={tr("Roll {0} now", s.name)} aria-label={tr("Roll {0} now", s.name)}>
                  ▶
                </button>
                <button className="icon-btn saved-roll-x" onClick={() => removeSaved(s)} title={tr("Remove “{0}”", s.name)} aria-label={tr("Remove {0}", s.name)}>
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* ---------- dice buttons */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {DICE.map((d) => {
          const n = countOf(d);
          return (
            <button
              key={d}
              className={`die-btn ${n ? "has" : ""}`}
              style={{ ["--die" as string]: dieColor(d) }}
              onClick={(e) => changeDie(d, e.shiftKey ? -1 : 1)}
              onContextMenu={(e) => {
                e.preventDefault();
                changeDie(d, -1);
              }}
              title={tr("Add a d{0} — right-click or Shift-click removes one", d)}
              aria-label={tr("Add a d{0}{1}", d, n ? tr(" ({0} in the roll)", n) : "")}
            >
              <DieIcon sides={d} size={24} filled={n > 0} />
              <span>d{d}</span>
              {n > 0 && <span className="die-count">{n}</span>}
            </button>
          );
        })}
      </div>

      {/* ---------- the tray: what will be rolled */}
      <div className="dice-tray">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", minHeight: 30 }}>
          {hasDice ? (
            parsed!.groups.map((g, i) => (
              <button key={`${g.sides}-${g.sign}-${i}`} className="tray-chip" style={{ ["--die" as string]: dieColor(g.sides) }} onClick={() => removeGroup(i)} title={tr("Remove {0}d{1}", g.count, g.sides)}>
                {g.sign < 0 && <span>−</span>}
                <DieIcon sides={g.sides} size={18} filled />
                <span>{g.count > 1 ? `${g.count}×` : ""}d{g.sides}</span>
                <span className="tray-x">✕</span>
              </button>
            ))
          ) : (
            <span className="faint small">{parsed ? tr("Click dice above to build a roll.") : tr("Not a formula yet — try 1d20 + 5.")}</span>
          )}
          {formula && (
            <button className="btn btn-ghost btn-sm" style={{ marginLeft: "auto", padding: "2px 7px" }} onClick={() => { edit(""); setLabel(null); }} title={tr("Clear the roll")}>
              {tr("Clear")}
            </button>
          )}
        </div>
        <input
          className="input"
          value={formula}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") doRoll(formula, rollLabel);
          }}
          placeholder={tr("or type it: 1d20 + 5")}
          aria-label={tr("Dice formula")}
          spellCheck={false}
          style={{ fontVariantNumeric: "tabular-nums", fontWeight: formula ? 600 : 400, borderColor: parsed ? undefined : "var(--danger)" }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span className="label" style={{ margin: 0 }}>{tr("Bonus")}</span>
          <div className="stepper">
            <button onClick={() => setMod(mod - 1)} disabled={!parsed} aria-label={tr("Lower the bonus")} title={tr("Lower the bonus")}>−</button>
            <input
              value={modDraft ?? signed(mod)}
              onFocus={(e) => {
                setModDraft(mod ? String(mod) : "");
                setTimeout(() => e.target.select(), 0);
              }}
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9+\-−]/g, "").replace("−", "-");
                setModDraft(v);
                const n = parseInt(v, 10);
                setMod(Number.isNaN(n) ? 0 : n);
              }}
              onBlur={() => setModDraft(null)}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") { e.preventDefault(); setModDraft(null); setMod(mod + 1); }
                if (e.key === "ArrowDown") { e.preventDefault(); setModDraft(null); setMod(mod - 1); }
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              disabled={!parsed}
              inputMode="numeric"
              aria-label={tr("Bonus (type a number, or use the arrows)")}
            />
            <button onClick={() => setMod(mod + 1)} disabled={!parsed} aria-label={tr("Raise the bonus")} title={tr("Raise the bonus")}>+</button>
          </div>
          <span style={{ flex: 1 }} />
          <button className="btn btn-sm" onClick={startSave} disabled={!hasDice || naming !== null} title={tr("Save this roll with a name, like “Sword attack”")}>
            {tr("☆ Save")}
          </button>
        </div>
      </div>

      {/* ---------- save / roll */}
      {naming !== null ? (
        <form
          style={{ display: "flex", gap: 6 }}
          onSubmit={(e) => {
            e.preventDefault();
            commitSave();
          }}
        >
          <input
            ref={nameRef}
            className="input"
            value={naming}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setNaming(null)}
            placeholder={tr("Name it — e.g. Sword attack")}
            aria-label={tr("Name for this roll")}
            maxLength={60}
            style={{ flex: 1, width: 0 }}
            autoFocus
          />
          <button className="btn btn-primary" disabled={!naming.trim()}>{tr("Save")}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setNaming(null)}>{tr("Cancel")}</button>
        </form>
      ) : (
        <div style={{ display: "flex", gap: 6 }}>
          <button
            className="btn btn-primary"
            style={{ flex: 1, minWidth: 0, justifyContent: "center" }}
            disabled={busy || !hasDice}
            onClick={() => doRoll(formula, rollLabel)}
            title={tr("Roll it (Enter in the formula box)")}
          >
            <span className="ellipsis">{tr("🎲 Roll")}{rollLabel ? ` ${rollLabel}` : ""}</span>
          </button>
          {secretHint && (
            <button
              type="button"
              className={`btn ${secret ? "active" : ""}`}
              onClick={() => setSecret((v) => !v)}
              title={secretHint}
              aria-pressed={secret}
              style={{ padding: "7px 9px" }}
            >
              {secret ? tr("🤫 Secret") : "🤫"}
            </button>
          )}
        </div>
      )}
      {error && <div className="small" style={{ color: "#ffb4b4" }}>{error}</div>}
      {saved.length === 0 && naming === null && (
        <div className="faint" style={{ fontSize: 11.5, marginTop: -4 }}>
          {tr("Tip: ☆ Save rolls you use a lot, like “Sword attack” — they stay here for next time.")}
        </div>
      )}

      {/* ---------- log */}
      {latest ? (
        <RollCard r={latest} big mine={!!me && latest.roller_name === me} />
      ) : (
        <div className="faint small" style={{ padding: "6px 2px" }}>
          {tr("No rolls yet.")}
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

// ------------------------------------------------------------------- log ---

function groupsOf(r: DiceRoll): { count: number; sides: number; sign: number; rolls: number[] }[] {
  const d = r.detail;
  if (d?.groups?.length) return d.groups;
  const sides = typeof d?.sides === "number" ? d.sides : parseFormula(r.formula)?.groups[0]?.sides ?? 6;
  return [{ count: d?.rolls?.length ?? 0, sides, sign: 1, rolls: d?.rolls ?? [] }];
}

/** Natural 20 / natural 1 when the roll is a single d20 (plus any bonus). */
function natural(r: DiceRoll): "crit" | "fumble" | null {
  const g = groupsOf(r);
  if (g.length !== 1 || g[0].sides !== 20 || g[0].rolls.length !== 1 || g[0].sign < 0) return null;
  return g[0].rolls[0] === 20 ? "crit" : g[0].rolls[0] === 1 ? "fumble" : null;
}

function RollCard({ r, big, mine }: { r: DiceRoll; big?: boolean; mine?: boolean }) {
  const nat = natural(r);
  const totalColor = nat === "crit" ? "var(--ok)" : nat === "fumble" ? "var(--danger)" : "var(--text)";
  const groups = groupsOf(r);
  const mod = r.detail?.modifier ?? 0;
  const label = typeof r.detail?.label === "string" ? r.detail.label : null;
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
          {label ? <span style={{ fontWeight: 600 }}>· {label}</span> : null}{" "}
          <span className="muted">{label ? <span className="faint">({r.formula})</span> : r.formula}</span>
          {r.visibility === "private" && <span className="badge" style={{ marginLeft: 6 }} title={tr("Secret roll")}>{tr("🤫 secret")}</span>}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 8px", fontSize: 11.5, marginTop: 2 }} className="faint">
          {groups.map((g, i) => (
            <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
              {g.sign < 0 && "−"}
              <span style={{ color: dieColor(g.sides), display: "inline-flex" }}>
                <DieIcon sides={g.sides} size={big ? 15 : 13} filled />
              </span>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>{g.rolls.join(" · ")}</span>
            </span>
          ))}
          {mod ? <span>{mod > 0 ? "+" : "−"} {Math.abs(mod)}</span> : null}
          {nat === "crit" && <span style={{ color: "var(--ok)", fontWeight: 700 }}>{tr("natural 20!")}</span>}
          {nat === "fumble" && <span style={{ color: "var(--danger)", fontWeight: 700 }}>{tr("natural 1")}</span>}
        </div>
      </div>
      <div style={{ fontSize: big ? 28 : 16, fontWeight: 800, color: totalColor, fontVariantNumeric: "tabular-nums" }}>{r.total}</div>
    </div>
  );
}
