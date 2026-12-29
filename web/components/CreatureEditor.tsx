"use client";

import { useEffect, useState } from "react";
import { API_URL, api, getToken, mediaUrl } from "../lib/api";
import type { Creature } from "../lib/types";
import { Modal, friendlyError, useUI } from "./ui";
import { tr } from "../lib/i18n";

interface Props {
  creature: Creature;
  onChange: (c: Creature) => void;
  onClose: () => void;
  onDelete: (c: Creature) => void;
}

/** Loads a protected (DM-only) image by fetching with the auth header. */
function AuthImage({ path, alt }: { path: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoked: string | null = null;
    (async () => {
      try {
        const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
        if (!res.ok) return;
        revoked = URL.createObjectURL(await res.blob());
        setUrl(revoked);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [path]);
   
  return url ? <img src={url} alt={alt} style={thumb} /> : <div style={thumbEmpty}>{tr("loading…")}</div>;
}

function ImageSlot({
  label,
  hint,
  path,
  protectedAsset,
  round,
  onUpload,
}: {
  label: string;
  hint: string;
  path: string | null | undefined;
  protectedAsset?: boolean;
  round?: boolean;
  onUpload: (f: File) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const take = async (f: File | undefined) => {
    if (!f || !f.type.startsWith("image/")) return;
    setBusy(true);
    try {
      await onUpload(f);
    } finally {
      setBusy(false);
    }
  };
  const shape = round ? { borderRadius: "50%" } : {};
  return (
    <label
      className={`dropzone ${over ? "over" : ""}`}
      style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: 10, borderWidth: 1, flex: 1 }}
      title={tr("{0} — click or drop an image", hint)}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files?.[0]);
      }}
    >
      <span style={{ fontSize: 12, fontWeight: 600, color: protectedAsset ? "var(--dm)" : "var(--text)" }}>{label}</span>
      {busy ? (
        <div style={{ ...thumbEmpty, ...shape }}>{tr("Uploading…")}</div>
      ) : path ? (
        protectedAsset ? (
          <AuthImage path={path} alt={label} />
        ) : (
           
          <img src={mediaUrl(path) ?? ""} alt={label} style={{ ...thumb, ...shape }} />
        )
      ) : (
        <div style={{ ...thumbEmpty, ...shape }}>{tr("＋ Add")}</div>
      )}
      <span className="faint" style={{ fontSize: 11, textAlign: "center" }}>{hint}</span>
      <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );
}

const VIS = [
  { v: "hidden", icon: "🔒", title: tr("DM only"), text: tr("Players can't click it for info.") },
  { v: "campaign_public", icon: "👁", title: tr("Players"), text: tr("Players see the public part when they click the token.") },
  { v: "server_shared", icon: "📚", title: tr("Bestiary"), text: tr("Also shared (public part only) with other DMs on this server.") },
];

export default function CreatureEditor({ creature, onChange, onClose, onDelete }: Props) {
  const { toast, confirm } = useUI();
  const [c, setC] = useState<Creature>(creature);
  const [saving, setSaving] = useState(false);
  useEffect(() => setC(creature), [creature]);

  const set = (patch: Partial<Creature>) => setC((prev) => ({ ...prev, ...patch }));
  const dirty =
    c.name !== creature.name ||
    c.type !== creature.type ||
    c.visibility !== creature.visibility ||
    c.public_stats !== creature.public_stats ||
    (c.hidden_stats ?? "") !== (creature.hidden_stats ?? "");

  const save = async () => {
    if (!c.name.trim()) {
      toast(tr("Give the creature a name first."), { kind: "error" });
      return;
    }
    setSaving(true);
    try {
      const updated = await api.updateCreature(c.id, {
        name: c.name.trim(),
        type: c.type,
        visibility: c.visibility,
        public_stats: c.public_stats,
        hidden_stats: c.hidden_stats,
      });
      onChange(updated);
      toast(tr("Saved · {0}", updated.name), { kind: "ok" });
      onClose();
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't save the creature.")), { kind: "error" });
    } finally {
      setSaving(false);
    }
  };

  const upload = async (kind: "token" | "display" | "hidden", f: File) => {
    try {
      const updated = await api.uploadCreatureImage(c.id, kind, f);
      // Keep unsaved text edits; take only the new image path.
      const key = `${kind}_image_path` as const;
      setC((prev) => ({ ...prev, [key]: updated[key] }));
      onChange({ ...creature, [key]: updated[key] });
      toast(tr("{0} updated", kind === "token" ? tr("Token art") : kind === "display" ? tr("Portrait") : tr("Secret image")), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Upload failed.")), { kind: "error" });
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: tr("Delete {0}?", creature.name),
      body: tr("Its stats and images are removed for good. Tokens already on a map stay as plain discs."),
      confirmLabel: tr("Delete creature"),
      danger: true,
    });
    if (ok) {
      onDelete(creature);
      onClose();
    }
  };

  return (
    <Modal onClose={onClose} dirty={dirty} width={600}>
      <div
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
        }}
      >
        <div className="modal-head">
          <h2>{tr("Edit creature")}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={tr("Close")}>✕</button>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <input autoFocus className="input input-lg" value={c.name} onChange={(e) => set({ name: e.target.value })} placeholder={tr("Name")} style={{ flex: 1, fontWeight: 600 }} />
          <select className="select" value={c.type} onChange={(e) => set({ type: e.target.value })} title={tr("Player characters can be claimed by players from the table link")}>
            <option value="creature">{tr("Creature")}</option>
            <option value="npc">{tr("NPC")}</option>
            <option value="player">{tr("Player character")}</option>
          </select>
        </div>

        <span className="field-label">{tr("Who can see it")}</span>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
          {VIS.map((o) => {
            const on = (c.visibility ?? "hidden") === o.v;
            return (
              <button key={o.v} type="button" className={`btn ${on ? "active" : ""}`} style={{ flexDirection: "column", alignItems: "flex-start", whiteSpace: "normal", textAlign: "left", gap: 2, padding: "8px 10px" }} onClick={() => set({ visibility: o.v })}>
                <span style={{ fontWeight: 600 }}>{o.icon} {o.title}</span>
                <span className="faint" style={{ fontSize: 11.5 }}>{o.text}</span>
              </button>
            );
          })}
        </div>

        <span className="field-label">{tr("Images")}</span>
        <div style={{ display: "flex", gap: 8 }}>
          <ImageSlot label={tr("Token")} hint={tr("Round disc on the map")} round path={c.token_image_path} onUpload={(f) => upload("token", f)} />
          <ImageSlot label={tr("Portrait")} hint={tr("Shown when players click")} path={c.display_image_path} onUpload={(f) => upload("display", f)} />
          <ImageSlot label={tr("🔒 Secret image")} hint={tr("Only you ever see it")} path={c.hidden_image_path} protectedAsset onUpload={(f) => upload("hidden", f)} />
        </div>

        <label className="field-label" htmlFor="pub">{tr("Public stats — what players see when they click")}</label>
        <textarea id="pub" className="textarea" value={c.public_stats} onChange={(e) => set({ public_stats: e.target.value })} rows={3} placeholder={tr("AC 13 · A hulking shape in rusted mail…")} />

        <label className="field-label" htmlFor="sec" style={{ color: "var(--dm)" }}>{tr("🔒 Secret notes — only you")}</label>
        <textarea id="sec" className="textarea" value={c.hidden_stats ?? ""} onChange={(e) => set({ hidden_stats: e.target.value })} rows={4} placeholder={tr("HP 27 · Tactics, weaknesses, true identity…")} style={{ borderColor: "rgba(240,192,96,.3)" }} />

        <div className="modal-foot">
          <button className="btn btn-danger" onClick={remove}>{tr("Delete")}</button>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className="faint small">{dirty ? tr("Unsaved changes") : ""}</span>
            <button className="btn" onClick={onClose}>{tr("Cancel")}</button>
            <button className="btn btn-primary" onClick={save} disabled={saving} title={tr("Save (Ctrl+Enter)")}>
              {saving ? tr("Saving…") : tr("Save")} <span className="kbd">{tr("Ctrl ↵")}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

const thumb: React.CSSProperties = { width: 78, height: 78, objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" };
const thumbEmpty: React.CSSProperties = { width: 78, height: 78, display: "grid", placeItems: "center", borderRadius: 10, background: "var(--surface-2)", color: "var(--faint)", fontSize: 12 };
