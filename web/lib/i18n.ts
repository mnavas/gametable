/**
 * The interface in English and Spanish.
 *
 * `tr("Save")` returns the sentence in the reader's language; the English text is
 * the key, so code stays readable and a missing translation shows English, never a
 * code. Values go in as {0}, {1}…: tr("{0} free", 3).
 *
 * The language is read once, when the page loads (their choice, else the browser's),
 * and switching reloads the page. That keeps `tr` a plain function that also works
 * outside components. Pages only draw in the browser (see LanguageGate), so the
 * server never has to guess a language.
 */
import es from "./es";

export type Lang = "en" | "es";
const KEY = "gametable_lang";

function detect(): Lang {
  if (typeof window === "undefined") return "en";
  const asked = new URLSearchParams(window.location.search).get("lang");
  if (asked === "es" || asked === "en") { try { localStorage.setItem(KEY, asked); } catch { /* private mode */ } return asked; }
  try { const saved = localStorage.getItem(KEY); if (saved === "es" || saved === "en") return saved; } catch { /* private mode */ }
  return (navigator.language || "").toLowerCase().startsWith("es") ? "es" : "en";
}

export const lang: Lang = detect();

export function setLang(l: Lang) {
  localStorage.setItem(KEY, l);
  const u = new URL(window.location.href);
  u.searchParams.delete("lang");
  window.history.replaceState(null, "", u);
  window.location.reload();
}

/**
 * A sentence the server wrote. Its numbers become {0}, {1}… to find the Spanish:
 * "Try again in 15 seconds" is looked up as "Try again in {0} seconds".
 */
export function trServer(text: string): string {
  if (lang !== "es" || es[text]) return tr(text);
  const nums: string[] = [];
  const key = text.replace(/\d+/g, (n) => `{${nums.push(n) - 1}}`);
  return es[key] ? tr(key, ...nums) : text;
}

export function tr(text: string, ...values: (string | number | boolean | null | undefined)[]): string {
  const s = lang === "es" ? es[text] ?? text : text;
  return values.length ? s.replace(/\{(\d)\}/g, (_, i) => String(values[Number(i)] || (values[Number(i)] === 0 ? 0 : ""))) : s;
}

/** Dates and numbers the way the reader writes them. */
export const locale = lang === "es" ? "es" : undefined;

/** "1 map", "3 maps". Both words need their Spanish. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${tr(n === 1 ? one : many)}`;
