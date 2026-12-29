"use client";

import { useEffect, useState } from "react";
import { lang, setLang } from "../lib/i18n";

/** Draws the page once it runs in the browser, where the reader's language is known. */
export function LanguageGate({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.documentElement.lang = lang;
    setReady(true);
  }, []);
  if (ready) return <>{children}</>;
  // Only shows after a while (CSS): then this browser, an old TV most likely, can't run the app.
  return (
    <div className="too-old">
      <p>This browser is too old for GameTable. Connect a computer to this screen with an HDMI cable, or use a newer browser.</p>
      <p lang="es">Este navegador es muy antiguo para GameTable. Conecta una computadora a esta pantalla con un cable HDMI o usa un navegador más nuevo.</p>
    </div>
  );
}

export function LanguageSwitch() {
  return (
    <span className="lang" role="group" aria-label="Language / Idioma">
      {([["es", "Español"], ["en", "English"]] as const).map(([k, label]) => (
        <button key={k} type="button" lang={k} aria-pressed={lang === k} className={lang === k ? "on" : ""} onClick={() => lang !== k && setLang(k)}>
          {label}
        </button>
      ))}
    </span>
  );
}
