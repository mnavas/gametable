"use client";

import { useEffect, useState } from "react";
import { api, mediaUrl } from "../lib/api";
import type { BestiaryEntry, Creature } from "../lib/types";
import { Modal, friendlyError, useUI } from "./ui";

interface Props {
  campaignId: string;
  onClose: () => void;
  onAdded: (c: Creature) => void;
}

/** Browse creatures other DMs have shared to the server, and copy one in. */
export default function BestiaryBrowser({ campaignId, onClose, onAdded }: Props) {
  const { toast } = useUI();
  const [q, setQ] = useState("");
  const [entries, setEntries] = useState<BestiaryEntry[] | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const rows = await api.listBestiary(q);
        if (!cancelled) {
          setEntries(rows);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(friendlyError(err, "Couldn't load the bestiary."));
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  async function add(entry: BestiaryEntry) {
    setAdding(entry.id);
    try {
      const created = await api.copyFromBestiary(entry.id, campaignId);
      onAdded(created);
      setAdded((s) => new Set(s).add(entry.id));
      toast(`Added ${created.name} to this campaign`, { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, "Couldn't add that creature."), { kind: "error" });
    } finally {
      setAdding(null);
    }
  }

  return (
    <Modal onClose={onClose} width={620}>
      <div className="modal-head">
        <h2>📚 Shared bestiary</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <p className="muted small" style={{ margin: "6px 0 12px" }}>
        Creatures other DMs on this server have shared. Adding one copies its public name, stats and art into this
        campaign — then add your own secret notes.
      </p>
      <input autoFocus className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name…" style={{ width: "100%" }} />

      {error && <div className="small" style={{ color: "#ffb4b4", marginTop: 10 }}>{error}</div>}

      <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
        {entries === null ? (
          <div className="faint small">Loading…</div>
        ) : entries.length === 0 ? (
          <div className="empty" style={{ padding: 20 }}>
            <p className="empty-title">{q ? `Nothing matches “${q}”` : "Nothing shared yet"}</p>
            <span className="small">Share one of your own: open a creature and choose <strong>📚 Bestiary</strong> under “Who can see it”.</span>
          </div>
        ) : (
          entries.map((e) => (
            <div key={e.id} className="card" style={{ display: "flex", alignItems: "center", gap: 12, padding: 10, borderRadius: 10 }}>
              {e.token_image_path ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaUrl(e.token_image_path) ?? ""} alt="" className="thumb" style={{ width: 46, height: 46 }} />
              ) : (
                <span className="thumb" style={{ width: 46, height: 46 }}>{e.name.slice(0, 1)}</span>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600, display: "flex", gap: 6, alignItems: "center" }}>
                  <span className="ellipsis">{e.name}</span>
                  <span className="badge">{e.type}</span>
                  {e.mine && <span className="badge badge-accent">yours</span>}
                </div>
                {e.public_stats && <div className="muted small" style={{ maxHeight: 36, overflow: "hidden" }}>{e.public_stats}</div>}
                <div className="faint" style={{ fontSize: 11 }}>shared by {e.contributor}</div>
              </div>
              <button className={`btn ${added.has(e.id) ? "" : "btn-primary"}`} onClick={() => add(e)} disabled={adding === e.id}>
                {adding === e.id ? "Adding…" : added.has(e.id) ? "✓ Add again" : "Add"}
              </button>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
