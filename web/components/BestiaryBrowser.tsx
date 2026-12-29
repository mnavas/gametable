"use client";

import { useEffect, useState } from "react";
import { api, mediaUrl } from "../lib/api";
import type { BestiaryEntry, Creature } from "../lib/types";
import { Modal, friendlyError, useUI } from "./ui";
import { tr } from "../lib/i18n";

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
        if (!cancelled) setError(friendlyError(err, tr("Couldn't load the bestiary.")));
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
      toast(tr("Added {0} to this campaign", created.name), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't add that creature.")), { kind: "error" });
    } finally {
      setAdding(null);
    }
  }

  return (
    <Modal onClose={onClose} width={620}>
      <div className="modal-head">
        <h2>{tr("📚 Shared bestiary")}</h2>
        <button className="icon-btn" onClick={onClose} aria-label={tr("Close")}>✕</button>
      </div>
      <p className="muted small" style={{ margin: "6px 0 12px" }}>
        {tr("Creatures other DMs on this server have shared. Adding one copies its public name, stats and art into this campaign — then add your own secret notes.")}
      </p>
      <input autoFocus className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search by name…")} style={{ width: "100%" }} />

      {error && <div className="small" style={{ color: "#ffb4b4", marginTop: 10 }}>{error}</div>}

      <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
        {entries === null ? (
          <div className="faint small">{tr("Loading…")}</div>
        ) : entries.length === 0 ? (
          <div className="empty" style={{ padding: 20 }}>
            <p className="empty-title">{q ? tr("Nothing matches “{0}”", q) : tr("Nothing shared yet")}</p>
            <span className="small">{tr("Share one of your own: open a creature and choose")}{" "}<strong>{tr("📚 Bestiary")}</strong>{" "}{tr("under “Who can see it”.")}</span>
          </div>
        ) : (
          entries.map((e) => (
            <div key={e.id} className="card" style={{ display: "flex", alignItems: "center", gap: 12, padding: 10, borderRadius: 10 }}>
              {e.token_image_path ? (
                 
                <img src={mediaUrl(e.token_image_path) ?? ""} alt="" className="thumb" style={{ width: 46, height: 46 }} />
              ) : (
                <span className="thumb" style={{ width: 46, height: 46 }}>{e.name.slice(0, 1)}</span>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600, display: "flex", gap: 6, alignItems: "center" }}>
                  <span className="ellipsis">{e.name}</span>
                  <span className="badge">{e.type}</span>
                  {e.mine && <span className="badge badge-accent">{tr("yours")}</span>}
                </div>
                {e.public_stats && <div className="muted small" style={{ maxHeight: 36, overflow: "hidden" }}>{e.public_stats}</div>}
                <div className="faint" style={{ fontSize: 11 }}>{tr("shared by {0}", e.contributor)}</div>
              </div>
              <button className={`btn ${added.has(e.id) ? "" : "btn-primary"}`} onClick={() => add(e)} disabled={adding === e.id}>
                {adding === e.id ? tr("Adding…") : added.has(e.id) ? tr("✓ Add again") : tr("Add")}
              </button>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
