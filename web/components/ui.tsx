"use client";

// Shared UI pieces: toasts (with undo), confirm dialog, modal shell,
// keyboard-shortcut sheet and the live connection indicator.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { WSStatus } from "../lib/useWS";
import { tr } from "../lib/i18n";

// ---------------------------------------------------------------- toasts ---

interface ToastAction {
  label: string;
  run: () => void;
}
interface ToastItem {
  id: number;
  text: string;
  kind: "info" | "ok" | "error";
  action?: ToastAction;
}
type ToastFn = (text: string, opts?: { kind?: ToastItem["kind"]; action?: ToastAction; ms?: number }) => void;

interface ConfirmOpts {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}
type ConfirmFn = (opts: ConfirmOpts) => Promise<boolean>;

const UICtx = createContext<{ toast: ToastFn; confirm: ConfirmFn } | null>(null);

export function UIProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pending, setPending] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const toast = useCallback<ToastFn>((text, opts = {}) => {
    const id = ++seq.current;
    const kind = opts.kind ?? "info";
    setToasts((t) => [...t.slice(-2), { id, text, kind, action: opts.action }]);
    const ms = opts.ms ?? (opts.action ? 7000 : kind === "error" ? 6500 : 3200);
    setTimeout(() => dismiss(id), ms);
  }, [dismiss]);

  const confirm = useCallback<ConfirmFn>(
    (opts) => new Promise<boolean>((resolve) => setPending({ ...opts, resolve })),
    [],
  );

  const settle = (v: boolean) => {
    pending?.resolve(v);
    setPending(null);
  };

  return (
    <UICtx.Provider value={{ toast, confirm }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === "error" ? "error" : ""}`}>
            <span className="toast-icon">{t.kind === "error" ? "⚠️" : t.kind === "ok" ? "✓" : "•"}</span>
            <span>{t.text}</span>
            {t.action && (
              <button
                className="btn btn-sm"
                onClick={() => {
                  t.action!.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button className="icon-btn" style={{ width: 24, height: 24, fontSize: 12 }} onClick={() => dismiss(t.id)} aria-label={tr("Dismiss")}>
              ✕
            </button>
          </div>
        ))}
      </div>
      {pending && (
        <Modal onClose={() => settle(false)} width={420}>
          <div className="modal-head">
            <h2>{pending.title}</h2>
          </div>
          {pending.body && <div className="muted" style={{ marginTop: 8 }}>{pending.body}</div>}
          <div className="modal-foot" style={{ justifyContent: "flex-end" }}>
            <button className="btn" onClick={() => settle(false)}>{tr("Cancel")}</button>
            <button autoFocus className={`btn ${pending.danger ? "btn-danger" : "btn-primary"}`} onClick={() => settle(true)}>
              {pending.confirmLabel ?? tr("OK")}
            </button>
          </div>
        </Modal>
      )}
    </UICtx.Provider>
  );
}

export function useUI() {
  const ctx = useContext(UICtx);
  if (!ctx) throw new Error("useUI must be used inside <UIProvider>");
  return ctx;
}

/** Turn any thrown error into one short sentence for a person. */
export function friendlyError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : "";
  if (!msg) return fallback;
  if (/failed to fetch|networkerror|load failed/i.test(msg)) return tr("Can't reach the GameTable server — check that it's running.");
  return msg;
}

// ----------------------------------------------------------------- modal ---

/**
 * Modal shell. Esc and clicking outside call `onClose`; when `dirty` is true they ask
 * before throwing away unsaved changes.
 */
export function Modal({
  children,
  onClose,
  width = 560,
  dirty = false,
}: {
  children: ReactNode;
  onClose: () => void;
  width?: number;
  dirty?: boolean;
}) {
  const tryClose = useCallback(() => {
    if (dirty && !window.confirm(tr("Discard your unsaved changes?"))) return;
    onClose();
  }, [dirty, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        tryClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [tryClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && tryClose()}>
      <div className="modal" style={{ width: `min(${width}px, 100%)` }} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

// --------------------------------------------------------- shortcut sheet ---

export function ShortcutSheet({ groups, onClose }: { groups: { title: string; keys: [string, string][] }[]; onClose: () => void }) {
  return (
    <Modal onClose={onClose} width={520}>
      <div className="modal-head">
        <h2>{tr("Keyboard shortcuts")}</h2>
        <button className="icon-btn" onClick={onClose} aria-label={tr("Close")}>✕</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 28px", marginTop: 12 }}>
        {groups.map((g) => (
          <div key={g.title} style={{ marginBottom: 10 }}>
            <p className="label" style={{ margin: "6px 0 8px" }}>{g.title}</p>
            {g.keys.map(([k, what]) => (
              <div key={k + what} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "3px 0", fontSize: 13 }}>
                <span className="muted">{what}</span>
                <span style={{ display: "flex", gap: 3 }}>
                  {k.split(" ").map((p) => <span key={p} className="kbd">{p}</span>)}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------ connection ---

export function ConnectionDot({ status }: { status: WSStatus }) {
  const map = {
    open: { color: "var(--ok)", text: tr("Live") },
    connecting: { color: "var(--dm)", text: tr("Connecting…") },
    closed: { color: "var(--danger)", text: tr("Reconnecting…") },
  } as const;
  const s = map[status] ?? map.connecting;
  return (
    <span
      className="small"
      style={{ display: "inline-flex", alignItems: "center", gap: 6, color: status === "open" ? "var(--muted)" : s.color }}
      title={status === "open" ? tr("Connected — changes sync live") : tr("Lost the live connection — retrying automatically")}
    >
      <span className="dot" style={{ background: s.color, boxShadow: status === "open" ? "0 0 0 3px var(--ok-soft)" : undefined }} />
      {s.text}
    </span>
  );
}

/** True when the keyboard event came from a text field (so global shortcuts should ignore it). */
export function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/** Brand mark: a d20-ish hexagon in the accent colour (same art as app/icon.svg). */
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="32,4 56,18 56,46 32,60 8,46 8,18" fill="#6366F1" />
      <polygon points="32,15 47,42 17,42" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M32 15 L32 4 M47 42 L56 46 M17 42 L8 46" stroke="#c7c8ff" strokeWidth="2.5" />
    </svg>
  );
}
