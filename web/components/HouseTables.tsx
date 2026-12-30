"use client";

// Tavern mode, the house's side: who is waiting for an answer, the tables, and what was played.

import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { lang, locale, plural, tr } from "../lib/i18n";
import type { Booking, HouseUser, PastTable } from "../lib/types";
import { dayAndTime, soon, toLocal } from "./TableAsk";
import { friendlyError, useUI } from "./ui";

export default function HouseTables({ users, places }: { users: HouseUser[]; places: string[] }) {
  const { toast, confirm } = useUI();
  const [rows, setRows] = useState<Booking[] | null>(null);
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => api.houseTables().then(setRows).catch(() => undefined), []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [load]);

  async function decide(b: Booking, data: Partial<Booking>, said: string) {
    try {
      await api.decideTable(b.id, data);
      toast(said, { kind: "ok" });
      return true;
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't save that.")), { kind: "error" });
      return false;
    } finally {
      void load();
    }
  }
  async function close(b: Booking) {
    const early = new Date(b.starts_at) > new Date();
    const ok = await confirm({
      title: early ? tr("Take this table back?") : tr("Close this table?"),
      body: early ? tr("The DM sees a no, and players can't come in.") : tr("Players and screens leave now. The DM keeps everything."),
      confirmLabel: early ? tr("Take it back") : tr("Close the table"),
    });
    if (ok) await decide(b, { status: early ? "refused" : "closed" }, early ? tr("Taken back") : tr("Table closed"));
  }

  if (!rows) return null;
  const asked = rows.filter((b) => b.status === "asked");
  const yes = rows.filter((b) => b.status === "approved");
  const dms = users.filter((u) => u.status === "active");
  return (
    <>
      {asked.length > 0 && (
        <section className="card sect attn">
          <h2>🔔 {tr("They ask for a table")}</h2>
          {asked.map((b) => <Asked key={b.id} b={b} places={places} busyPlaces={yes} onDecide={(d, s) => decide(b, d, s)} />)}
        </section>
      )}
      <section className="card sect">
        <h2>{tr("Tables")}</h2>
        {yes.length === 0 && <p className="muted small">{tr("No tables yet. When a DM asks for one it appears here by itself.")}</p>}
        {yes.map((b) => (
          <div key={b.id} className="person">
            <span style={{ flex: 1, minWidth: 0 }}>
              <b style={{ display: "block" }}>{b.dm_here && <span className="dot" style={{ background: "var(--ok)", display: "inline-block", marginRight: 6 }} />}{dayAndTime(b.starts_at)} · {b.place || tr("no table chosen")}</b>
              <span className="muted small" style={{ display: "block" }}>
                {[b.dm, b.title || tr("adventure not chosen yet"), b.kind === "open" ? tr("open to players") : tr("private party"), b.seated ? tr("{0} of {1} seated", b.seated, b.people) : plural(b.people, "person", "people")].join(" · ")}
              </span>
            </span>
            {places.length > 0 && (
              <select className="select" value={b.place} aria-label={tr("Which table")} onChange={(e) => void decide(b, { place: e.target.value }, tr("Saved"))}>
                <option value="">{tr("Which table")}</option>
                {[...new Set([...places, ...(b.place ? [b.place] : [])])].map((p) => <option key={p}>{p}</option>)}
              </select>
            )}
            <button className="btn btn-sm" onClick={() => void close(b)}>{new Date(b.starts_at) > new Date() ? tr("Take it back") : tr("Close")}</button>
          </div>
        ))}
        {adding ? <Reserve dms={dms} places={places} onDone={() => { setAdding(false); void load(); }} /> : (
          <button className="btn btn-sm" style={{ marginTop: 12 }} onClick={() => setAdding(true)}>＋ {tr("Reserve a table for a DM")}</button>
        )}
      </section>
      <History />
    </>
  );
}

function Asked({ b, places, busyPlaces, onDecide }: { b: Booking; places: string[]; busyPlaces: Booking[]; onDecide: (d: Partial<Booking>, said: string) => Promise<boolean> }) {
  const start = new Date(b.starts_at).getTime(), end = start + b.hours * 36e5;
  const taken = new Set(busyPlaces.filter((o) => new Date(o.starts_at).getTime() < end && new Date(o.starts_at).getTime() + o.hours * 36e5 > start).map((o) => o.place));
  // The first free one, until they choose; another table may be given away meanwhile.
  const [chosen, setPlace] = useState<string | null>(null);
  const place = chosen === null || taken.has(chosen) ? places.find((p) => !taken.has(p)) ?? "" : chosen;
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (status: Booking["status"], said: string) => {
    setBusy(true);
    await onDecide({ status, reply: reply.trim(), ...(status === "approved" ? { place } : {}) }, said);
    setBusy(false);
  };
  return (
    <div className="asked">
      <b>{b.dm} · {dayAndTime(b.starts_at)}</b>
      <p className="muted small" style={{ margin: "2px 0 8px" }}>{[b.title, b.kind === "open" ? tr("open to players") : tr("private party"), plural(b.people, "person", "people"), tr("{0} h", b.hours)].join(" · ")}</p>
      {b.note && <p className="small" style={{ margin: "0 0 8px" }}>💬 {b.note}</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {places.length > 0 && (
          <select className="select" value={place} onChange={(e) => setPlace(e.target.value)} aria-label={tr("Which table")}>
            <option value="">{tr("Which table")}</option>
            {places.map((p) => <option key={p} value={p} disabled={taken.has(p)}>{taken.has(p) ? tr("{0} (taken)", p) : p}</option>)}
          </select>
        )}
        <input className="input input-sm" style={{ flex: "1 1 150px" }} value={reply} maxLength={400} onChange={(e) => setReply(e.target.value)} placeholder={tr("Answer (optional)")} aria-label={tr("Answer (optional)")} />
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void go("approved", tr("{0} has a table", b.dm))}>{tr("Accept")}</button>
        <button className="btn btn-sm" disabled={busy} onClick={() => void go("refused", tr("{0} knows it's a no", b.dm))}>{tr("Say no")}</button>
      </div>
    </div>
  );
}

function Reserve({ dms, places, onDone }: { dms: HouseUser[]; places: string[]; onDone: () => void }) {
  const { toast } = useUI();
  const [user, setUser] = useState(dms[0]?.id ?? "");
  const [at, setAt] = useState(soon);
  const [people, setPeople] = useState("5");
  const [kind, setKind] = useState<Booking["kind"]>("party");
  const [place, setPlace] = useState("");
  return (
    <form
      style={{ marginTop: 12 }}
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api.reserveTable({ user_id: user, starts_at: new Date(at).toISOString(), hours: 4, people: Number(people), kind, place, note: "" });
          toast(tr("Reserved. The DM sees it in Invite players."), { kind: "ok" });
          onDone();
        } catch (err) {
          toast(friendlyError(err, tr("Couldn't save that.")), { kind: "error" });
        }
      }}
    >
      <div className="ask-grid">
        <label>{tr("DM")}<select className="select" value={user} onChange={(e) => setUser(e.target.value)} required>{dms.map((u) => <option key={u.id} value={u.id}>{u.display_name}</option>)}</select></label>
        <label>{tr("When")}<input className="input input-sm" type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} /></label>
        <label>{tr("People")}<input className="input input-sm" type="number" min={1} max={60} required value={people} onChange={(e) => setPeople(e.target.value)} /></label>
        <label>{tr("For whom")}<select className="select" value={kind} onChange={(e) => setKind(e.target.value as Booking["kind"])}><option value="party">{tr("private party")}</option><option value="open">{tr("open to players")}</option></select></label>
        {places.length > 0 && <label>{tr("Which table")}<select className="select" value={place} onChange={(e) => setPlace(e.target.value)}><option value="">—</option>{places.map((p) => <option key={p}>{p}</option>)}</select></label>}
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
        <button className="btn btn-primary btn-sm">{tr("Reserve")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>{tr("Cancel")}</button>
      </div>
    </form>
  );
}

/** Which DM ran how many tables, for whatever the house wants to do with it. */
function History() {
  const { toast } = useUI();
  const [month, setMonth] = useState(() => toLocal(new Date()).slice(0, 7));
  const [rows, setRows] = useState<PastTable[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || !/^\d{4}-\d{2}$/.test(month)) return;
    const [y, m] = month.split("-").map(Number);
    api.houseHistory(new Date(y, m - 1, 1).toISOString(), new Date(y, m, 1).toISOString()).then(setRows).catch((err) => toast(friendlyError(err, tr("Couldn't open this page.")), { kind: "error" }));
  }, [open, month, toast]);
  const by = new Map<string, { tables: number; people: number }>();
  for (const r of rows) by.set(r.dm, { tables: (by.get(r.dm)?.tables ?? 0) + 1, people: (by.get(r.dm)?.people ?? 0) + r.people });

  function download() {
    const cell = (v: string | number) => {
      const s = String(v);
      return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; // a name must not run as a formula
    };
    const sep = lang === "es" ? ";" : ",";
    const head = [tr("Date"), tr("Hours"), tr("DM"), tr("Adventure"), tr("Table"), tr("For whom"), tr("People")];
    const lines = rows.map((r) => [new Date(r.starts_at).toLocaleString(locale), String(r.hours), r.dm, r.title, r.place, r.kind === "open" ? tr("open to players") : tr("private party"), r.people]);
    const url = URL.createObjectURL(new Blob(["\ufeff" + [head, ...lines].map((l) => l.map(cell).join(sep)).join("\r\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `gametable-${month}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  return (
    <section className="card sect">
      <h2><button className="btn btn-ghost" style={{ marginLeft: -12 }} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} {tr("Tables played")}</button></h2>
      {open && (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "8px 0 12px" }}>
            <input className="input input-sm" type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label={tr("Month")} />
            <button className="btn btn-sm" disabled={!rows.length} onClick={download}>⬇ {tr("For a spreadsheet")}</button>
          </div>
          {rows.length === 0 ? <p className="muted small">{tr("No tables that month.")}</p> : [...by].sort((a, b) => b[1].tables - a[1].tables).map(([dm, n]) => (
            <div key={dm} className="person"><b style={{ flex: 1 }}>{dm}</b><span className="muted small">{plural(n.tables, "table")} · {plural(n.people, "person", "people")}</span></div>
          ))}
        </>
      )}
    </section>
  );
}
