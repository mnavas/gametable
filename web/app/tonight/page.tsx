"use client";

// Public page: the tables people can sit down at tonight. For a phone, a TV by the door,
// or printed as a poster with a QR code.

import Link from "next/link";
import { useEffect, useState } from "react";
import { LanguageSwitch } from "../../components/Language";
import Qr from "../../components/Qr";
import { dayAndTime } from "../../components/TableAsk";
import { Logo } from "../../components/ui";
import { api } from "../../lib/api";
import { tr } from "../../lib/i18n";
import { joinOrigin } from "../../lib/net";
import type { Tonight } from "../../lib/types";

export default function TonightPage() {
  const [data, setData] = useState<Tonight | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const load = () => api.tonight().then((d) => { setData(d); setFailed(false); }).catch(() => setFailed(true));
    void load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, []);

  if (!data)
    return <main className="empty" style={{ height: "100dvh" }}><Logo size={40} />{failed ? tr("Can't reach GameTable. Trying again…") : tr("Looking for tables…")}</main>;

  const origin = joinOrigin(data.lan_address);
  const place = data.name || "GameTable";
  return (
    <main className="tn">
      <div className="tn-screen">
        <header className="tn-head">
          <Logo size={34} />
          <div>
            <h1>{tr("Tables tonight")}</h1>
            <p>{place}</p>
          </div>
          <div className="tn-tools">
            <button className="btn" onClick={() => window.print()} title={tr("A page with a QR code for the wall or the tables")}>🖨 {tr("Print a poster")}</button>
            <LanguageSwitch />
          </div>
        </header>

        {!data.board ? (
          <p className="tn-none">{tr("This page is turned off here. Ask your DM for the link to your table.")}</p>
        ) : data.tables.length === 0 ? (
          <div className="tn-none">
            <p style={{ fontSize: 40, margin: 0 }}>🎲</p>
            <p><b>{tr("No open tables right now")}</b></p>
            <p>{tr("When a DM opens a table to new players, it appears here by itself.")}</p>
          </div>
        ) : (
          <div className="tn-grid">
            {data.tables.map((t) => (
              <article key={t.token} className={`tn-card ${t.free ? "" : "full"}`}>
                <div className="tn-body">
                  <h2>{t.name}</h2>
                  <p className="tn-meta">
                    {tr("DM: {0}", t.dm)}
                    {(t.starts_at || t.when) && <span> · 🕖 {t.starts_at ? dayAndTime(t.starts_at) : t.when}</span>}
                    {t.place && <span> · 📍 {t.place}</span>}
                    {t.level && <span> · {t.level}</span>}
                  </p>
                  {t.blurb && <p className="tn-blurb">{t.blurb}</p>}
                  <p className="tn-free">
                    {t.seats === 0 ? tr("Come and watch, or ask the DM for a character") : t.free ? <><b>{t.free}</b> {t.free === 1 ? tr("character free") : tr("characters free")}</> : tr("Full: you can still watch")}
                  </p>
                  <Link href={`/play/${t.token}`} className={`btn btn-lg ${t.free ? "btn-primary" : ""}`}>{t.free ? tr("Take a seat") : tr("Watch")}</Link>
                </div>
                <div className="tn-qr"><Qr text={`${origin}/play/${t.token}`} alt={tr("QR code to join the table")} /><span>{tr("Scan to join")}</span></div>
              </article>
            ))}
          </div>
        )}
        <p className="tn-foot">{tr("No app and no account: pick a character and play from your phone.")}</p>
      </div>

      {/* Only on paper */}
      <div className="tn-poster">
        <p className="tn-poster-place">{place}</p>
        <h1>{tr("Sit down and play tonight")}</h1>
        <Qr text={`${origin}/tonight`} alt="QR" />
        <ol>
          <li>{tr("Join our Wi-Fi.")}</li>
          <li>{tr("Point your phone's camera at the code.")}</li>
          <li>{tr("Pick a table and a character. No app, no account.")}</li>
        </ol>
        <p className="tn-poster-url">{origin.replace(/^https?:\/\//, "")}/tonight</p>
      </div>
    </main>
  );
}
