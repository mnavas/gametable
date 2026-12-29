"use client";

import { useState } from "react";
import { api, setToken } from "../lib/api";
import { tr } from "../lib/i18n";
import type { User } from "../lib/types";
import { Modal, friendlyError, useUI } from "./ui";

/** Your own account: change the password. */
export default function Account({ me, onClose }: { me: User; onClose: () => void }) {
  const { toast } = useUI();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.changePassword(current, next);
      setToken(r.access_token);
      toast(tr("Password changed. Your other devices have to sign in again."), { kind: "ok" });
      onClose();
    } catch (err) {
      setError(friendlyError(err, tr("Couldn't change the password.")));
      setBusy(false);
    }
  }

  return (
    <Modal onClose={onClose} width={400}>
      <div className="modal-head">
        <h2>{me.display_name}</h2>
        <button className="icon-btn" onClick={onClose} aria-label={tr("Close")}>✕</button>
      </div>
      <p className="muted small" style={{ margin: 0 }}>{me.email}</p>
      <form onSubmit={submit}>
        {error && <div className="err small" style={{ marginTop: 12 }}>{error}</div>}
        <input type="email" autoComplete="username" value={me.email} readOnly hidden />
        <label className="field-label" htmlFor="cur">{tr("Current password")}</label>
        <input id="cur" className="input input-lg" style={{ width: "100%" }} type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        <label className="field-label" htmlFor="new">{tr("New password")}</label>
        <input id="new" className="input input-lg" style={{ width: "100%" }} type="password" autoComplete="new-password" minLength={8} required value={next} onChange={(e) => setNext(e.target.value)} />
        <p className="faint small" style={{ margin: "4px 0 0" }}>{tr("At least 8 characters.")}</p>
        <div className="modal-foot" style={{ justifyContent: "flex-end" }}>
          <button className="btn btn-primary" disabled={busy}>{tr("Change password")}</button>
        </div>
      </form>
    </Modal>
  );
}
