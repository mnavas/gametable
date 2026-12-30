"use client";

// Tavern mode, the DM's side: ask the house for a table. Until it says yes, players wait outside.

import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { locale, plural, tr } from "../lib/i18n";
import type { Booking, MyTable } from "../lib/types";
import { friendlyError, useUI } from "./ui";

const two = (n: number) => String(n).padStart(2, "0");
/** What <input type="datetime-local"> wants, on this device's clock. */
export const toLocal = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
/** The next half hour. */
export const soon = () => toLocal(new Date(Math.ceil(Date.now() / 1.8e6) * 1.8e6));

export function dayAndTime(iso: string): string {
  const d = new Date(iso), today = new Date();
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 864e5);
  const time = d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const day = days === 0 ? tr("Today") : days === 1 ? tr("Tomorrow") : d.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "short" });
  return `${day}, ${time}`;
}

export default function TableAsk({ campaignId }: { campaignId: string }) {
  const { toast } = useUI();
  const [mine, setMine] = useState<MyTable | null>(null);
  const [asking, setAsking] = useState(false);
  const [kind, setKind] = useState<Booking["kind"]>("party");
  const [at, setAt] = useState(soon);
  const [hours, setHours] = useState("4");
  const [people, setPeople] = useState("4");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.myTable(campaignId).then(setMine).catch(() => undefined), [campaignId]);
  useEffect(() => {
    void load();
    const t = setInterval(load, 6000); // the answer can arrive any moment
    return () => clearInterval(t);
  }, [load]);
  if (!mine?.tavern) return null;

  async function run(what: () => Promise<unknown>, said?: string) {
    setBusy(true);
    try {
      await what();
      await load();
      if (said) toast(said, { kind: "ok" });
      return true;
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't save that.")), { kind: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run(
      () => api.askTable(campaignId, { kind, starts_at: new Date(at).toISOString(), hours: Number(hours), people: Number(people), note: note.trim() }),
      mine?.skips ? tr("Your table is ready") : tr("Sent. The house will answer here."),
    );
    if (ok) { setAsking(false); setNote(""); }
  }

  const none = mine.tables.length === 0 && mine.reserved.length === 0;
  return (
    <div className="walk">
      <b>🍺 {tr("Your table at the house")}</b>
      {mine.paused ? (
        <p className="small" style={{ margin: "4px 0 0", color: "var(--dm)" }}>{tr("The house paused your account. You can prepare and export, but players can't come in.")}</p>
      ) : (
        <p className="small" style={{ margin: "4px 0 0", color: mine.open ? "var(--ok)" : "var(--dm)" }}>
          {mine.open ? tr("Players can come in.") : tr("Players can't come in until the house gives you a table.")}
        </p>
      )}

      {mine.tables.map((b) => (
        <div key={b.id} className="bk">
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>{dayAndTime(b.starts_at)}</b> <span className={`badge ${b.status === "approved" ? "badge-ok" : b.status === "refused" ? "badge-dm" : ""}`}>{b.status === "approved" ? tr("yes") : b.status === "refused" ? tr("no") : tr("waiting for the house")}</span>
            <span className="muted small" style={{ display: "block" }}>{[b.place, b.kind === "open" ? tr("open to players") : tr("my party"), plural(b.people, "person", "people")].filter(Boolean).join(" · ")}</span>
            {b.reply && <span className="small" style={{ display: "block" }}>💬 {b.reply}</span>}
          </span>
          {b.status !== "refused" && new Date(b.starts_at) > new Date() && (
            <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void run(() => api.cancelTable(campaignId, b.id), tr("Cancelled"))}>{tr("Cancel it")}</button>
          )}
        </div>
      ))}
      {mine.reserved.map((b) => (
        <div key={b.id} className="bk">
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>{dayAndTime(b.starts_at)}</b>
            <span className="muted small" style={{ display: "block" }}>{[b.place, tr("the house reserved it for you")].filter(Boolean).join(" · ")}</span>
          </span>
          <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void run(() => api.useTable(campaignId, b.id), tr("Your table is ready"))}>{tr("Play this here")}</button>
        </div>
      ))}

      {!mine.paused && (asking || none ? (
        <form onSubmit={send} style={{ marginTop: 10 }}>
          <div className="choices">
            {([["party", tr("My party"), tr("Private: only who has your link")], ["open", tr("Open to players"), tr("On the Tables tonight page")]] as const).map(([k, label, hint]) => (
              <button key={k} type="button" className={`choice ${kind === k ? "on" : ""}`} aria-pressed={kind === k} onClick={() => setKind(k)}><b>{label}</b><span>{hint}</span></button>
            ))}
          </div>
          <div className="ask-grid">
            <label>{tr("When")}<input className="input input-sm" type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} /></label>
            <label>{tr("Hours")}<input className="input input-sm" type="number" min={0.5} max={24} step={0.5} required value={hours} onChange={(e) => setHours(e.target.value)} /></label>
            <label>{tr("People")}<input className="input input-sm" type="number" min={1} max={60} required value={people} onChange={(e) => setPeople(e.target.value)} /></label>
          </div>
          <input className="input input-sm" style={{ width: "100%", marginTop: 6 }} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr("A note for the house (optional)")} aria-label={tr("A note for the house (optional)")} />
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <button className="btn btn-primary btn-sm" disabled={busy}>{mine.skips ? tr("Open my table") : tr("Ask for a table")}</button>
            {!none && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsking(false)}>{tr("Cancel")}</button>}
          </div>
        </form>
      ) : (
        <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => { setAt(soon()); setAsking(true); }}>＋ {tr("Ask for another day")}</button>
      ))}
    </div>
  );
}
