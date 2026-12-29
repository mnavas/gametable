"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { LanguageSwitch } from "./Language";
import { Logo } from "./ui";
import { tr } from "../lib/i18n";

/** Centered card used by the sign-in and register screens. */
export default function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20, background: "radial-gradient(ellipse at top, #1d1d33 0%, var(--bg) 60%)" }}>
      <div style={{ width: "min(380px, 100%)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "center", marginBottom: 18 }}>
          <Logo size={34} />
          <strong style={{ fontSize: 20 }}>{tr("GameTable")}</strong>
        </div>
        <div className="card" style={{ padding: 26 }}>
          <h1 style={{ margin: 0, fontSize: 21 }}>{title}</h1>
          <p className="muted" style={{ margin: "6px 0 18px" }}>{subtitle}</p>
          {children}
        </div>
        <p className="faint small" style={{ textAlign: "center", marginTop: 16 }}>
          {tr("Players don't need an account — they join with the link the DM shares.")}
        </p>
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <Link href="/tonight" className="small">{tr("Tables tonight")}</Link>
          <LanguageSwitch />
        </div>
      </div>
    </main>
  );
}
