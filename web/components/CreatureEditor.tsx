"use client";

import { useEffect, useState } from "react";
import { API_URL, api, getToken, mediaUrl } from "../lib/api";
import type { Creature } from "../lib/types";
import { Modal, friendlyError, useUI } from "./ui";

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
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={alt} style={thumb} /> : <div style={thumbEmpty}>loading…</div>;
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
      title={`${hint} — click or drop an image`}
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
        <div style={{ ...thumbEmpty, ...shape }}>Uploading…</div>
      ) : path ? (
        protectedAsset ? (
          <AuthImage path={path} alt={label} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl(path) ?? ""} alt={label} style={{ ...thumb, ...shape }} />
        )
      ) : (
        <div style={{ ...thumbEmpty, ...shape }}>＋ Add</div>
      )}
      <span className="faint" style={{ fontSize: 11, textAlign: "center" }}>{hint}</span>
      <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );
}

const VIS = [
  { v: "hidden", icon: "🔒", title: "DM only", text: "Players can't click it for info." },
  { v: "campaign_public", icon: "👁", title: "Players", text: "Players see the public part when they click the token." },
  { v: "server_shared", icon: "📚", title: "Bestiary", text: "Also shared (public part only) with other DMs on this server." },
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
      toast("Give the creature a name first.", { kind: "error" });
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
      toast(`Saved · ${updated.name}`, { kind: "ok" });
      onClose();
    } catch (err) {
      toast(friendlyError(err, "Couldn't save the creature."), { kind: "error" });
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
      toast(`${kind === "token" ? "Token art" : kind === "display" ? "Portrait" : "Secret image"} updated`, { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, "Upload failed."), { kind: "error" });
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${creature.name}?`,
      body: "Its stats and images are removed for good. Tokens already on a map stay as plain discs.",
      confirmLabel: "Delete creature",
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
          <h2>Edit creature</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <input autoFocus className="input input-lg" value={c.name} onChange={(e) => set({ name: e.target.value })} placeholder="Name" style={{ flex: 1, fontWeight: 600 }} />
          <select className="select" value={c.type} onChange={(e) => set({ type: e.target.value })} title="Player characters can be claimed by players from the table link">
            <option value="creature">Creature</option>
            <option value="npc">NPC</option>
            <option value="player">Player character</option>
          </select>
        </div>

        <span className="field-label">Who can see it</span>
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

        <span className="field-label">Images</span>
        <div style={{ display: "flex", gap: 8 }}>
          <ImageSlot label="Token" hint="Round disc on the map" round path={c.token_image_path} onUpload={(f) => upload("token", f)} />
          <ImageSlot label="Portrait" hint="Shown when players click" path={c.display_image_path} onUpload={(f) => upload("display", f)} />
          <ImageSlot label="🔒 Secret image" hint="Only you ever see it" path={c.hidden_image_path} protectedAsset onUpload={(f) => upload("hidden", f)} />
        </div>

        <label className="field-label" htmlFor="pub">Public stats — what players see when they click</label>
        <textarea id="pub" className="textarea" value={c.public_stats} onChange={(e) => set({ public_stats: e.target.value })} rows={3} placeholder="AC 13 · A hulking shape in rusted mail…" />

        <label className="field-label" htmlFor="sec" style={{ color: "var(--dm)" }}>🔒 Secret notes — only you</label>
        <textarea id="sec" className="textarea" value={c.hidden_stats ?? ""} onChange={(e) => set({ hidden_stats: e.target.value })} rows={4} placeholder="HP 27 · Tactics, weaknesses, true identity…" style={{ borderColor: "rgba(240,192,96,.3)" }} />

        <div className="modal-foot">
          <button className="btn btn-danger" onClick={remove}>Delete</button>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className="faint small">{dirty ? "Unsaved changes" : ""}</span>
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving} title="Save (Ctrl+Enter)">
              {saving ? "Saving…" : "Save"} <span className="kbd">Ctrl ↵</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

const thumb: React.CSSProperties = { width: 78, height: 78, objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" };
const thumbEmpty: React.CSSProperties = { width: 78, height: 78, display: "grid", placeItems: "center", borderRadius: 10, background: "var(--surface-2)", color: "var(--faint)", fontSize: 12 };
