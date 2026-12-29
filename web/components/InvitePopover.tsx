"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { api, isLoopback } from "../lib/api";
import { browserLanAddresses, checkReachable, loadSavedAddress, saveAddress, toBase, type Reach } from "../lib/net";
import type { Campaign } from "../lib/types";
import { friendlyError, Modal, useUI } from "./ui";
import WalkIns from "./WalkIns";
import { tr } from "../lib/i18n";

type Mode = "network" | "local";
type Status =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "reach"; reach: Reach }
  | { kind: "found"; text: string }
  | { kind: "notfound"; docker: boolean };

/** Share the table link: pick the address other devices use, check it works, copy or scan it. */
export default function InvitePopover({ campaign, onCampaign, onClose }: { campaign: Campaign; onCampaign: (c: Campaign) => void; onClose: () => void }) {
  const campaignId = campaign.id;
  const { toast, confirm } = useUI();
  const [token, setToken] = useState<string | null>(null);
  const [linkId, setLinkId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("network");
  const [address, setAddress] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [qr, setQr] = useState<string | null>(null);
  const [bigQr, setBigQr] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const checkSeq = useRef(0);

  const pageIsLocal = typeof window !== "undefined" && isLoopback(window.location.hostname);
  const base = mode === "local" ? new URL(window.location.origin) : toBase(address);
  const url = token && base ? `${base.origin}/play/${token}` : null;

  // --- the table link itself
  useEffect(() => {
    (async () => {
      try {
        const links = await api.listShareLinks(campaignId);
        let link = links.find((l) => !l.revoked);
        if (!link) link = await api.createShareLink(campaignId, "Table link");
        setToken(link.token);
        setLinkId(link.id);
      } catch (err) {
        setError(friendlyError(err, tr("Couldn't get a table link.")));
      }
    })();
  }, [campaignId]);

  // --- starting address: the one this page is open on, else the saved one, else look for it
  useEffect(() => {
    const s = loadSavedAddress();
    setSaved(s);
    if (!pageIsLocal) setAddress(window.location.host);
    else if (s) setAddress(s);
    else void detect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Put a found address in the box and check it straight away (even if it didn't change). */
  const applyFound = (addr: string, text: string) => {
    setAddress(addr);
    setStatus({ kind: "found", text });
    const b = toBase(addr);
    if (b) void recheck(b);
  };

  async function detect() {
    setMode("network");
    setStatus({ kind: "checking" });
    if (!isLoopback(window.location.hostname)) {
      applyFound(window.location.host, tr("This page is already open on a shareable address."));
      return;
    }
    let docker = false;
    try {
      const r = await api.networkAddresses();
      docker = r.in_docker;
      if (r.addresses.length) {
        applyFound(r.addresses[0], r.source === "env" ? tr("Found it in your settings (HOST_LAN_IP).") : tr("Found your computer's network address."));
        return;
      }
    } catch {
      /* fall through to the browser */
    }
    const ips = await browserLanAddresses();
    if (ips.length) {
      applyFound(ips[0], tr("Found your computer's network address."));
      return;
    }
    setStatus({ kind: "notfound", docker });
  }

  // --- check the address whenever it settles
  useEffect(() => {
    if (mode !== "network" || !base) return;
    const seq = ++checkSeq.current;
    const t = setTimeout(async () => {
      setStatus((s) => (s.kind === "found" ? s : { kind: "checking" }));
      const reach = await checkReachable(base);
      if (seq === checkSeq.current) setStatus({ kind: "reach", reach });
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, base?.origin]);

  async function recheck(target: URL | null = base) {
    if (!target) return;
    const seq = ++checkSeq.current;
    setStatus((s) => (s.kind === "found" ? s : { kind: "checking" }));
    const reach = await checkReachable(target);
    if (seq === checkSeq.current) setStatus({ kind: "reach", reach });
  }

  // --- QR code for phones
  useEffect(() => {
    if (!url || mode !== "network") {
      setQr(null);
      setBigQr(null);
      return;
    }
    const opts = { margin: 1, color: { dark: "#14141b", light: "#ffffff" } };
    QRCode.toDataURL(url, { ...opts, width: 240 }).then(setQr).catch(() => setQr(null));
    QRCode.toDataURL(url, { ...opts, width: 720 }).then(setBigQr).catch(() => setBigQr(null));
  }, [url, mode]);
  const [showBig, setShowBig] = useState(false);

  // --- close on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.(".overlay")) onClose();
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [onClose]);

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast(tr("Table link copied — paste it in your group chat"), { kind: "ok" });
    } catch {
      toast(tr("Couldn't copy automatically — select the link and copy it."), { kind: "error" });
    }
  };

  const save = () => {
    const v = address.trim();
    saveAddress(v || null);
    setSaved(v || null);
    toast(v ? tr("Saved — invites will use {0}", v) : tr("Saved address cleared"), { kind: "ok" });
  };

  const replace = async () => {
    const ok = await confirm({
      title: tr("Make a new table link?"),
      body: tr("The current link stops working. Anyone using it is disconnected until you send them the new one."),
      confirmLabel: tr("Replace link"),
      danger: true,
    });
    if (!ok) return;
    try {
      if (linkId) await api.revokeShareLink(campaignId, linkId);
      const link = await api.createShareLink(campaignId, "Table link");
      setToken(link.token);
      setLinkId(link.id);
      toast(tr("New table link ready — the old one no longer works"), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't replace the link.")), { kind: "error" });
    }
  };

  const dirty = address.trim() !== (saved ?? "");

  return (
    <div ref={ref} className="floating invite">
      <p style={{ margin: "0 0 4px", fontWeight: 650 }}>{tr("Invite players")}</p>
      <p className="muted small" style={{ margin: "0 0 12px" }}>
        {tr("Anyone with this link joins as a player — no account needed. They pick their character when they arrive.")}
      </p>

      {error ? (
        <p className="small" style={{ color: "#ffb4b4" }}>{error}</p>
      ) : (
        <>
          {/* where the link points */}
          <p className="label" style={{ margin: "0 0 6px" }}>{tr("Players join from")}</p>
          <div className="tabs" style={{ marginBottom: 8 }}>
            <button className={`tab ${mode === "network" ? "active" : ""}`} onClick={() => setMode("network")}>
              {tr("📶 Other devices")}
            </button>
            <button className={`tab ${mode === "local" ? "active" : ""}`} onClick={() => setMode("local")}>
              {tr("💻 This computer only")}
            </button>
          </div>

          {mode === "network" ? (
            <>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="input"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && dirty && toBase(address) && save()}
                  placeholder={tr("192.168.1.20 · mypc.local · https://game.example.com")}
                  aria-label={tr("Address other devices use to reach GameTable")}
                  spellCheck={false}
                  style={{ flex: 1, width: 0, fontSize: 13, borderColor: address && !base ? "var(--danger)" : undefined }}
                />
                <button className="btn btn-sm" onClick={detect} title={tr("Look for this computer's address on your network")}>
                  {tr("Find it")}
                </button>
                <button className="btn btn-sm" onClick={save} disabled={!dirty || (!!address.trim() && !base)} title={tr("Use this address for invites from now on")}>
                  {dirty ? tr("Save") : tr("Saved ✓")}
                </button>
              </div>
              <AddressStatus status={status} address={address} base={base} onRecheck={() => recheck()} />
            </>
          ) : (
            <p className="small" style={{ margin: "0 0 4px", color: "var(--dm)" }}>
              {tr("⚠ This link only opens on this computer — phones and other laptops can't reach “localhost”. Use")}{" "}
              <button className="link-btn" onClick={() => setMode("network")}>{tr("Other devices")}</button>{" "}{tr("to share it.")}
            </p>
          )}

          {/* the link */}
          <div style={{ display: "flex", gap: 6, marginTop: 12 }}>
            <input className="input" readOnly value={url ?? (token ? tr("Enter an address above") : tr("Getting link…"))} onFocus={(e) => e.target.select()} style={{ flex: 1, width: 0, fontSize: 12.5 }} />
            <button className="btn btn-primary" onClick={copy} disabled={!url} autoFocus>{tr("Copy")}</button>
          </div>

          {qr && (
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12 }}>
              <button className="qr-btn" onClick={() => setShowBig(true)} title={tr("Show the QR code big — for a screen the whole table can see")}>
                <img src={qr} alt={tr("QR code of the table link")} width={112} height={112} />
                <span>⤢</span>
              </button>
              <p className="muted small" style={{ margin: 0 }}>
                <strong style={{ color: "var(--text)" }}>{tr("Scan to join.")}</strong>{" "}{tr("Point a phone's camera here — it opens the table straight away.")}{" "}
                <button className="link-btn" onClick={() => setShowBig(true)}>{tr("Show it big")}</button>{" "}{tr("for a screen everyone can see.")}
              </p>
            </div>
          )}
        </>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12 }}>
        {url ? <a className="small" href={url} target="_blank" rel="noreferrer">{tr("Open player view ↗")}</a> : <span />}
        <button className="btn btn-ghost btn-sm" onClick={replace} disabled={!token} title={tr("Revoke this link and make a new one")}>{tr("Replace link…")}</button>
      </div>

      <WalkIns campaign={campaign} onChange={onCampaign} />

      {showBig && bigQr && url && createPortal(
        <Modal onClose={() => setShowBig(false)} width={560}>
          <div style={{ textAlign: "center", padding: "8px 4px 4px" }}>
            <h2 style={{ margin: "0 0 4px" }}>{tr("Scan to join the table")}</h2>
            <p className="muted" style={{ margin: "0 0 16px" }}>{tr("Point your phone's camera at the code.")}</p>
            <img src={bigQr} alt={tr("QR code of the table link")} style={{ width: "min(420px, 70vh)", height: "auto", borderRadius: 12, display: "block", margin: "0 auto" }} />
            <p style={{ margin: "14px 0 4px", fontFamily: "ui-monospace, monospace", fontSize: 13, wordBreak: "break-all" }}>{url}</p>
            <button className="btn" style={{ marginTop: 10 }} onClick={() => setShowBig(false)}>{tr("Done")}{" "}<span className="kbd">Esc</span></button>
          </div>
        </Modal>,
        document.body,
      )}
    </div>
  );
}

function AddressStatus({ status, address, base, onRecheck }: { status: Status; address: string; base: URL | null; onRecheck: () => void }) {
  const line = (color: string, children: React.ReactNode) => (
    <div className="small" style={{ marginTop: 6, color, lineHeight: 1.45 }}>{children}</div>
  );
  if (address.trim() && !base) return line("#ffb4b4", tr("That doesn't look like an address. Try 192.168.1.20, mypc.local or https://game.example.com."));
  switch (status.kind) {
    case "checking":
      return line("var(--muted)", tr("Checking…"));
    case "found":
      return line("var(--muted)", <>{status.text}{" "}{tr("Checking it…")}</>);
    case "notfound":
      return line(
        "var(--muted)",
        <>
          {tr("Couldn't find it automatically")}{status.docker ? ` (${tr("GameTable runs in Docker, which can't see it")})` : ""}{". "}{tr("On this computer run")}{" "}
          <code>hostname -I</code>{" "}(Linux),{" "}<code>ipconfig getifaddr en0</code>{" "}{tr("(Mac) or")}{" "}<code>ipconfig</code>{" "}{tr("(Windows), type the address that starts with 192.168 or 10. here, and press Save. To skip this next time, add")}{" "}
          <code>HOST_LAN_IP=…</code>{" "}{tr("to your")}{" "}<code>.env</code>.
        </>,
      );
    case "reach":
      if (status.reach === "ok")
        return line("var(--ok)", <>✓ {tr("GameTable answers at {0}. Devices on the same Wi-Fi (or the internet, for an online address) can join.", base?.host)}</>);
      return line(
        "#ffb4b4",
        <>
          ✗ {status.reach === "no-web" ? tr("Nothing answers at {0}.", base?.origin) : tr("The page answers, but the game server doesn't.")}{" "}{tr("Check the address.")}{" "}
          <button className="link-btn" onClick={onRecheck}>{tr("Check again")}</button>
        </>,
      );
    default:
      return address ? null : line("var(--muted)", tr("Type the address phones should use, or press Find it."));
  }
}
