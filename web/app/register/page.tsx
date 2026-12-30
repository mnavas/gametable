"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AuthShell from "../../components/AuthShell";
import { friendlyError } from "../../components/ui";
import { api, setToken } from "../../lib/api";
import { tr } from "../../lib/i18n";
import type { House } from "../../lib/types";

export default function RegisterPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [house, setHouse] = useState<House | null>(null);
  const [code, setCode] = useState("");
  const [about, setAbout] = useState("");
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    api.house().then(setHouse).catch(() => undefined);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.register(email, password, displayName, code, about);
      if (!res) return setAsked(true); // the house has to say yes first
      setToken(res.access_token);
      router.push("/campaigns");
    } catch (err) {
      const msg = friendlyError(err, tr("Registration failed."));
      setError(/already registered|ya tiene cuenta/i.test(msg) ? tr("That email already has an account — sign in instead.") : msg);
      setBusy(false);
    }
  };

  const short = password.length > 0 && password.length < 8;

  if (house?.registration === "closed")
    return (
      <AuthShell title={tr("Ask for your account")} subtitle={tr("The person who runs {0} creates the DM accounts here.", house.name || "GameTable")}>
        <Link href="/login" className="btn btn-primary btn-lg btn-block">{tr("Sign in")}</Link>
      </AuthShell>
    );

  if (asked)
    return (
      <AuthShell title={tr("Your request was sent")} subtitle={tr("When {0} approves it you can sign in with your email and password.", house?.name || tr("the house"))}>
        <Link href="/login" className="btn btn-primary btn-lg btn-block">{tr("Sign in")}</Link>
      </AuthShell>
    );

  const first = house?.registration === "first";
  return (
    <AuthShell
      title={first ? tr("Welcome! Create the first account") : tr("Create your DM account")}
      subtitle={first ? tr("You run this GameTable: you decide who else can be a DM here.") : tr("One account per Dungeon Master on this server.")}
    >
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {error && <div className="small" style={errBox}>{error}</div>}
        <label className="field-label" htmlFor="dn" style={{ marginTop: 0 }}>{tr("Display name")}{" "}<span className="faint">{tr("— players see this")}</span></label>
        <input id="dn" className="input input-lg" autoFocus value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={tr("e.g. Mario")} required />
        <label className="field-label" htmlFor="email">{tr("Email")}</label>
        <input id="email" className="input input-lg" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label className="field-label" htmlFor="pw">{tr("Password")}</label>
        <input id="pw" className="input input-lg" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
        <span className="small" style={{ color: short ? "var(--dm)" : "var(--faint)", marginTop: 4 }}>
          {short ? tr("{0} more to go", 8 - password.length) : tr("At least 8 characters.")}
        </span>
        {house?.registration === "code" && (
          <>
            <label className="field-label" htmlFor="code">{tr("House code")} <span className="faint">— {tr("ask the person who runs this GameTable")}</span></label>
            <input id="code" className="input input-lg" style={{ textTransform: "uppercase", letterSpacing: ".15em" }} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} required />
          </>
        )}
        {house?.registration === "ask" && (
          <>
            <label className="field-label" htmlFor="about">{tr("About you")} <span className="faint">— {tr("the house reads it before approving you")}</span></label>
            <input id="about" className="input input-lg" value={about} maxLength={300} onChange={(e) => setAbout(e.target.value)} placeholder={tr("e.g. I run a beginners' table on Fridays")} />
          </>
        )}
        <button className="btn btn-primary btn-lg" style={{ marginTop: 16 }} disabled={busy}>{busy ? tr("Creating account…") : house?.registration === "ask" ? tr("Ask for an account") : tr("Create account")}</button>
        <p className="muted small" style={{ margin: "14px 0 0", textAlign: "center" }}>
          {tr("Already have one?")}{" "}<Link href="/login">{tr("Sign in")}</Link>
        </p>
      </form>
    </AuthShell>
  );
}

const errBox: React.CSSProperties = { background: "var(--danger-soft)", color: "#ffc4c4", padding: "9px 12px", borderRadius: 8, marginBottom: 6 };
