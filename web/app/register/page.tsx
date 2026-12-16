"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthShell from "../../components/AuthShell";
import { friendlyError } from "../../components/ui";
import { api, setToken } from "../../lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.register(email, password, displayName);
      setToken(res.access_token);
      router.push("/campaigns");
    } catch (err) {
      const msg = friendlyError(err, "Registration failed.");
      setError(/already registered/i.test(msg) ? "That email already has an account — sign in instead." : msg);
      setBusy(false);
    }
  };

  const short = password.length > 0 && password.length < 8;

  return (
    <AuthShell title="Create your DM account" subtitle="One account per Dungeon Master on this server.">
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {error && <div className="small" style={errBox}>{error}</div>}
        <label className="field-label" htmlFor="dn" style={{ marginTop: 0 }}>Display name <span className="faint">— players see this</span></label>
        <input id="dn" className="input input-lg" autoFocus value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Mario" required />
        <label className="field-label" htmlFor="email">Email</label>
        <input id="email" className="input input-lg" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label className="field-label" htmlFor="pw">Password</label>
        <input id="pw" className="input input-lg" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
        <span className="small" style={{ color: short ? "var(--dm)" : "var(--faint)", marginTop: 4 }}>
          {short ? `${8 - password.length} more character${8 - password.length === 1 ? "" : "s"} needed` : "At least 8 characters."}
        </span>
        <button className="btn btn-primary btn-lg" style={{ marginTop: 16 }} disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        <p className="muted small" style={{ margin: "14px 0 0", textAlign: "center" }}>
          Already have one? <Link href="/login">Sign in</Link>
        </p>
      </form>
    </AuthShell>
  );
}

const errBox: React.CSSProperties = { background: "var(--danger-soft)", color: "#ffc4c4", padding: "9px 12px", borderRadius: 8, marginBottom: 6 };
