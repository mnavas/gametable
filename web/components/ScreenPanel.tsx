"use client";

// The DM's side of the table screen: connect a TV, say what it shows, and make its
// squares one inch wide for miniatures.

import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { tr } from "../lib/i18n";
import { joinOrigin } from "../lib/net";
import { barInches, cm } from "../lib/ruler";
import type { ScreenSettings, ScreenView, TvScreen } from "../lib/types";
import { friendlyError, useUI } from "./ui";

interface Props {
  campaignId: string;
  screens: TvScreen[];
  hasMap: boolean;
  onAdded: (s: TvScreen) => void;
  onRemoved: (id: string) => void;
  /** Settings that go to the TV right away. */
  onUpdate: (id: string, data: { name?: string; settings?: Partial<ScreenSettings>; view?: Partial<ScreenView> }) => Promise<void>;
  onMode: (s: TvScreen, mode: ScreenView["mode"]) => void;
  onAim: () => void;
  onClose: () => void;
}

export default function ScreenPanel(p: Props) {
  const { toast } = useUI();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [lan, setLan] = useState<string | null>(null);
  const [adding, setAdding] = useState(p.screens.length === 0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    api.house().then((h) => setLan(h.lan_address)).catch(() => undefined);
  }, []);
  const name = () => (p.screens.length ? tr("Screen {0}", p.screens.length + 1) : tr("Table"));

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    try {
      const s = await api.connectScreen(p.campaignId, code, name());
      p.onAdded(s);
      setCode("");
      setAdding(false);
      toast(tr("📺 Your table is on that screen"), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't connect the screen.")), { kind: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function openHere() {
    // Opened first and pointed later: browsers block windows that open after waiting.
    const win = window.open("about:blank", "gametable-tv", "popup,width=960,height=600");
    if (!win) {
      toast(tr("Your browser blocked the window. Allow pop-ups for this page and try again."), { kind: "error" });
      return;
    }
    setBusy(true);
    try {
      const { secret, ...s } = await api.connectScreen(p.campaignId, "", name());
      win.location.href = `${window.location.origin}/tv#secret=${encodeURIComponent(secret ?? "")}`;
      p.onAdded(s);
      setAdding(false);
      toast(tr("Drag the new window to the other screen and press Full screen there."), { kind: "ok", ms: 8000 });
    } catch (err) {
      win.close();
      toast(friendlyError(err, tr("Couldn't open the screen.")), { kind: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={ref} className="floating sp">
      <div className="modal-head">
        <b style={{ fontSize: 15 }}>📺 {tr("Table screen")}</b>
        <button className="icon-btn" onClick={p.onClose} aria-label={tr("Close")}>✕</button>
      </div>
      {p.screens.length === 0 && <p className="muted small" style={{ margin: "0 0 10px" }}>{tr("Put the map on a TV or projector. It only shows what the players may see.")}</p>}

      {p.screens.map((s) => <OneScreen key={s.id} s={s} {...p} />)}

      {adding ? (
        <div className="sp-add">
          <form onSubmit={connect}>
            <p className="small" style={{ margin: "0 0 6px" }}><b>{tr("A TV with a browser, or another computer")}</b></p>
            <p className="muted small" style={{ margin: "0 0 8px" }}>
              {tr("Open this address there and type the code it shows:")} <code>{joinOrigin(lan).replace(/^https?:\/\//, "")}/tv</code>
            </p>
            <div style={{ display: "flex", gap: 6 }}>
              <input className="input sp-code" autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="····" aria-label={tr("Code on the screen")} autoComplete="off" spellCheck={false} />
              <button className="btn btn-primary" disabled={busy || code.trim().length < 4}>{tr("Connect")}</button>
            </div>
          </form>
          <div className="sp-or"><span>{tr("or")}</span></div>
          <button className="btn btn-block" onClick={() => void openHere()} disabled={busy}>🖥 {tr("A screen plugged into this computer")}</button>
        </div>
      ) : (
        <button className="btn btn-ghost btn-sm" onClick={() => setAdding(true)}>＋ {tr("Connect another screen")}</button>
      )}
    </div>
  );
}

function OneScreen({ s, hasMap, campaignId, onUpdate, onMode, onAim, onRemoved }: { s: TvScreen } & Props) {
  const { toast } = useUI();
  const [size, setSize] = useState(s.settings.diagonal_in ? String(s.settings.diagonal_in) : "");
  const [measured, setMeasured] = useState("");
  const [more, setMore] = useState(false);
  const inch = s.view.mode === "inch";
  const set = (settings: Partial<ScreenSettings>) => void onUpdate(s.id, { settings });
  const view = (v: Partial<ScreenView>) => void onUpdate(s.id, { view: v });
  const bar = barInches(s.settings.diagonal_in);
  const inches = Number(size.replace(",", "."));

  function saveSize() {
    if (inches >= 5 && inches <= 400 && inches !== s.settings.diagonal_in) set({ diagonal_in: inches, fine: 1 });
  }
  function correct() {
    const n = Number(measured.replace(",", "."));
    if (!(n > 0)) return;
    const real = n > bar * 1.6 ? n / 2.54 : n; // so much more than expected can only be centimetres
    const fine = Math.min(2, Math.max(0.5, (s.settings.fine * bar) / real));
    set({ fine });
    setMeasured("");
    toast(tr("Corrected. Measure once more to be sure."), { kind: "ok" });
  }

  const modes: [ScreenView["mode"], string, string][] = [
    ["fit", tr("Everything explored"), tr("Grows as you reveal the map")],
    ["area", tr("An area"), tr("Draw a box on your map")],
    ["inch", tr("For miniatures"), tr("Each square is 1 inch wide")],
  ];

  return (
    <div className="sp-one">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="dot" style={{ background: s.online ? "var(--ok)" : "var(--faint)" }} />
        <b className="ellipsis" style={{ flex: 1 }}>{s.name || tr("Table")}</b>
        <span className="faint small">{s.online ? tr("on") : tr("off: open /tv there")}</span>
        <button className={`btn btn-sm ${s.view.blank ? "active" : ""}`} aria-pressed={s.view.blank} onClick={() => view({ blank: !s.view.blank })} title={tr("Turn the picture black, for a break or a surprise")}>
          {s.view.blank ? tr("Show again") : tr("Go black")}
        </button>
      </div>

      <div className="choices three">
        {modes.map(([k, label, hint]) => (
          <button key={k} className={`choice ${s.view.mode === k ? "on" : ""}`} aria-pressed={s.view.mode === k} onClick={() => onMode(s, k)} disabled={!hasMap && k !== "fit"}>
            <b>{label}</b>
            <span>{hint}</span>
          </button>
        ))}
      </div>

      {inch && (
        <div className="sp-size">
          <label>
            {tr("Screen size, corner to corner")}
            <span>
              <input className="input num" inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value)} onBlur={saveSize} onKeyDown={(e) => e.key === "Enter" && saveSize()} placeholder="55" /> {tr("inches")}
            </span>
          </label>
          {!s.settings.diagonal_in ? (
            <p className="small" style={{ color: "var(--dm)" }}>{tr("Type the size of the TV so a square can be exactly 1 inch.")}</p>
          ) : s.view.calibrate ? (
            <div className="small">
              <p style={{ margin: "4px 0 6px" }}>{tr("The TV shows a bar. How long is it, in cm or inches? It should be {0} cm ({1} inches).", cm(bar), bar)}</p>
              <div style={{ display: "flex", gap: 6 }}>
                <input className="input num" inputMode="decimal" value={measured} onChange={(e) => setMeasured(e.target.value)} onKeyDown={(e) => e.key === "Enter" && correct()} placeholder={cm(bar)} aria-label={tr("Length of the bar")} />
                <button className="btn btn-sm" onClick={correct} disabled={!measured}>{tr("Correct it")}</button>
                <button className="btn btn-sm btn-primary" onClick={() => view({ calibrate: false })}>{tr("It is right")}</button>
              </div>
            </div>
          ) : (
            <button className="btn btn-sm" onClick={() => view({ calibrate: true })}>📏 {tr("Check it with a ruler")}</button>
          )}
        </div>
      )}
      {s.view.mode !== "fit" && hasMap && (
        <button className="btn btn-sm btn-block" onClick={onAim} disabled={!s.online}>🎯 {inch ? tr("Move what it shows on your map") : tr("Draw another area")} <span className="kbd">T</span></button>
      )}

      <button className="btn btn-ghost btn-sm" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "▾" : "▸"} {tr("What else it shows")}</button>
      {more && (
        <div className="sp-more">
          <label>{tr("Tokens")}
            <select className="select" value={s.settings.tokens} onChange={(e) => set({ tokens: e.target.value as ScreenSettings["tokens"] })}>
              <option value="all">{tr("All")}</option>
              <option value="no_party">{tr("Not the heroes: we use minis")}</option>
              <option value="none">{tr("None: all are minis")}</option>
            </select>
          </label>
          <label>{tr("Turned")}
            <select className="select" value={s.settings.rotate} onChange={(e) => set({ rotate: Number(e.target.value) })}>
              {[0, 90, 180, 270].map((d) => <option key={d} value={d}>{d}°</option>)}
            </select>
          </label>
          {([["grid", tr("Grid")], ["turns", tr("Turn order")], ["dice", tr("Dice rolls")], ["qr", tr("QR code to join")]] as const).map(([k, label]) => (
            <label key={k} className="switch"><input type="checkbox" checked={s.settings[k]} onChange={(e) => set({ [k]: e.target.checked })} /><span>{label}</span></label>
          ))}
          <button
            className="btn btn-sm btn-danger"
            onClick={async () => {
              try {
                await api.disconnectScreen(campaignId, s.id);
                onRemoved(s.id);
                toast(tr("That screen no longer shows your table"));
              } catch (err) {
                toast(friendlyError(err, tr("Couldn't disconnect it.")), { kind: "error" });
              }
            }}
          >
            {tr("Disconnect this screen")}
          </button>
        </div>
      )}
    </div>
  );
}
