// Share-link addresses: turn what the DM typed into a link base, find this computer's
// home-network address, and check that GameTable answers there.
import { isLoopback } from "./api";

const STORE_KEY = "gametable_link_address";

export const loadSavedAddress = () => (typeof window === "undefined" ? null : window.localStorage.getItem(STORE_KEY));
export const saveAddress = (v: string | null) => {
  if (v) window.localStorage.setItem(STORE_KEY, v);
  else window.localStorage.removeItem(STORE_KEY);
};

/**
 * "192.168.1.20", "mypc.local", "game.example.com:3000" or "https://game.example.com"
 * → the origin player links start with. Bare addresses keep this page's protocol, and
 * its port unless they name one — except dotted names that look public (have a TLD and
 * aren't an IP / .local), which are assumed to be a normal web address on the default port.
 */
export function toBase(input: string): URL | null {
  let v = input.trim().replace(/\/+$/, "");
  if (!v) return null;
  try {
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) {
      const host = v.split(/[/:]/)[0];
      const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
      const local = isIp || /\.local$/i.test(host) || !host.includes(".") || isLoopback(host);
      const hasPort = /:\d+$/.test(v);
      const port = !hasPort && local && window.location.port ? `:${window.location.port}` : "";
      v = `${local ? window.location.protocol : "https:"}//${v}${port}`;
    }
    const u = new URL(v);
    if (!/^https?:$/.test(u.protocol) || !u.hostname) return null;
    return new URL(u.origin);
  } catch {
    return null;
  }
}

/** Private IPv4 addresses the browser exposes over WebRTC (most browsers hide them now). */
export async function browserLanAddresses(timeoutMs = 1500): Promise<string[]> {
  if (typeof RTCPeerConnection === "undefined") return [];
  const found = new Set<string>();
  const pc = new RTCPeerConnection({ iceServers: [] });
  try {
    pc.createDataChannel("probe");
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, timeoutMs);
      pc.onicecandidate = (e) => {
        if (!e.candidate) {
          clearTimeout(t);
          resolve();
          return;
        }
        const ip = e.candidate.candidate.split(" ")[4];
        if (ip && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) found.add(ip);
      };
    });
  } catch {
    /* not available */
  } finally {
    pc.close();
  }
  return [...found];
}

async function answers(url: string, timeoutMs: number): Promise<boolean> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    // no-cors: we only need to know something answered, not read it.
    await fetch(url, { mode: "no-cors", cache: "no-store", signal: ctl.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

export type Reach = "ok" | "no-web" | "no-api";

/** Does GameTable answer at this link base — both the page and its API? */
export async function checkReachable(base: URL, timeoutMs = 3000): Promise<Reach> {
  const [web, api] = await Promise.all([
    answers(`${base.origin}/`, timeoutMs),
    answers(`${base.origin}/api/health`, timeoutMs),
  ]);
  return !web ? "no-web" : !api ? "no-api" : "ok";
}

/**
 * The address to put in a QR code: this page's own, unless it was opened as localhost,
 * which means nothing on a phone. Then the one the DM saved, or the one the server knows.
 */
export function joinOrigin(lanAddress?: string | null): string {
  if (!isLoopback(window.location.hostname)) return window.location.origin;
  const base = toBase(loadSavedAddress() ?? "") ?? toBase(lanAddress ?? "");
  return base?.origin ?? window.location.origin;
}
