"use client";

import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { Note } from "../lib/types";
import { Modal, friendlyError, useUI } from "./ui";

interface Props {
  campaignId: string;
  note: Note;
  onChange: (n: Note) => void;
  onClose: () => void;
  onDelete: (n: Note) => void;
}

/** Read / edit a campaign note, and flip it between DM-only and a player handout. */
export default function NotesEditor({ campaignId, note, onChange, onClose, onDelete }: Props) {
  const { toast } = useUI();
  const [n, setN] = useState<Note>(note);
  const [saving, setSaving] = useState(false);
  useEffect(() => setN(note), [note]);

  const set = (patch: Partial<Note>) => setN((prev) => ({ ...prev, ...patch }));
  const isPublic = (n.visibility ?? "hidden") === "public";
  const dirty = n.title !== note.title || n.body !== note.body || (n.visibility ?? "hidden") !== (note.visibility ?? "hidden");

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api.updateNote(campaignId, n.id, {
        title: n.title.trim() || "Untitled note",
        body: n.body,
        visibility: n.visibility ?? "hidden",
      });
      onChange(updated);
      const wasPublic = (note.visibility ?? "hidden") === "public";
      const nowPublic = updated.visibility === "public";
      toast(
        nowPublic && !wasPublic ? `Shared with players · ${updated.title}` : !nowPublic && wasPublic ? `Hidden from players · ${updated.title}` : `Saved · ${updated.title}`,
        { kind: "ok" },
      );
      onClose();
    } catch (err) {
      toast(friendlyError(err, "Couldn't save the note."), { kind: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={onClose} dirty={dirty} width={660}>
      <div
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
        }}
      >
        <div className="modal-head">
          <input
            autoFocus={note.title === "New note"}
            className="input input-lg"
            value={n.title}
            onChange={(e) => set({ title: e.target.value })}
            onFocus={(e) => note.title === "New note" && e.target.select()}
            placeholder="Title"
            style={{ flex: 1, fontWeight: 650, fontSize: 17 }}
          />
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="tabs" style={{ margin: "12px 0" }}>
          <button className={`tab ${!isPublic ? "active" : ""}`} onClick={() => set({ visibility: "hidden" })} title="Only you can read this" style={!isPublic ? { color: "var(--dm)" } : undefined}>
            🔒 DM only
          </button>
          <button className={`tab ${isPublic ? "active" : ""}`} onClick={() => set({ visibility: "public" })} title="Players read this in their Notes tab" style={isPublic ? { color: "var(--ok)" } : undefined}>
            👁 Player handout
          </button>
        </div>
        {isPublic && (
          <p className="small" style={{ margin: "-4px 0 10px", color: "var(--ok)" }}>
            Players will see this in their Notes tab as soon as you save.
          </p>
        )}

        <textarea
          className="textarea"
          value={n.body}
          onChange={(e) => set({ body: e.target.value })}
          rows={15}
          placeholder="Write freely — area descriptions, read-aloud text, tactics…"
          autoFocus={note.title !== "New note"}
        />

        <div className="modal-foot">
          <button className="btn btn-danger" onClick={() => { onDelete(note); onClose(); }} title="Delete (you can undo)">
            Delete
          </button>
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
