"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthShell from "../../components/AuthShell";
import { friendlyError } from "../../components/ui";
import { api, setToken } from "../../lib/api";
import { tr } from "../../lib/i18n";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(email, password);
      setToken(res.access_token);
      router.push("/campaigns");
    } catch (err) {
      setError(friendlyError(err, tr("Sign-in failed.")));
      setBusy(false);
    }
  };

  return (
    <AuthShell title={tr("Welcome back")} subtitle={tr("Sign in to run your table.")}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {error && <div className="small" style={errBox}>{error}</div>}
        <label className="field-label" htmlFor="email" style={{ marginTop: 0 }}>{tr("Email")}</label>
        <input id="email" className="input input-lg" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label className="field-label" htmlFor="pw">{tr("Password")}</label>
        <input id="pw" className="input input-lg" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button className="btn btn-primary btn-lg" style={{ marginTop: 18 }} disabled={busy}>{busy ? tr("Signing in…") : tr("Sign in")}</button>
        <p className="muted small" style={{ margin: "14px 0 0", textAlign: "center" }}>
          {tr("New here?")}{" "}<Link href="/register">{tr("Create a DM account")}</Link>
        </p>
      </form>
    </AuthShell>
  );
}

const errBox: React.CSSProperties = { background: "var(--danger-soft)", color: "#ffc4c4", padding: "9px 12px", borderRadius: 8, marginBottom: 6 };
