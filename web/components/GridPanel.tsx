"use client";

import { useState } from "react";
import { tr } from "../lib/i18n";
import type { GameMap } from "../lib/types";

export type GridFields = Pick<GameMap, "grid_type" | "grid_size" | "grid_offset_x" | "grid_offset_y" | "grid_color">;

/** Many map files say their size in squares: "tavern 30x20.jpg". Returns the square's pixels. */
export function gridFromName(name: string, w: number, h: number): number | null {
  for (const m of name.matchAll(/(\d{1,3})\s*[x×]\s*(\d{1,3})/gi)) {
    const cols = Number(m[1]), rows = Number(m[2]);
    if (cols < 4 || rows < 4 || !w || !h) continue;
    const a = w / cols, b = h / rows;
    if (Math.abs(a - b) / Math.max(a, b) < 0.04 && a >= 8) return a;
  }
  return null;
}

/** A box drawn over `n` × `n` squares of the picture says how big they are and where they start. */
export function gridFromBox(box: { x: number; y: number; w: number; h: number }, n: number): Partial<GridFields> {
  const size = (box.w + box.h) / 2 / n;
  return { grid_type: "square", grid_size: size, grid_offset_x: box.x % size, grid_offset_y: box.y % size };
}

export default function GridPanel({
  draft,
  width,
  cells,
  onCells,
  onDraft,
  onSave,
  onCancel,
}: {
  draft: GridFields;
  width: number;
  cells: number;
  onCells: (n: number) => void;
  onDraft: (d: Partial<GridFields>) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const on = draft.grid_type === "square";
  const across = width / draft.grid_size;
  const [typed, setTyped] = useState<string | null>(null);
  const nudge = (dx: number, dy: number) => onDraft({ grid_offset_x: draft.grid_offset_x + dx, grid_offset_y: draft.grid_offset_y + dy });
  return (
    <div className="floating gp">
      <div className="modal-head">
        <b>▦ {tr("Squares on this map")}</b>
        <label className="switch"><input type="checkbox" checked={on} onChange={(e) => onDraft({ grid_type: e.target.checked ? "square" : "none" })} /><span>{on ? tr("On") : tr("Off")}</span></label>
      </div>
      {on ? (
        <>
          <p className="small" style={{ margin: "0 0 8px" }}>
            <b>{tr("Quickest:")}</b> {tr("drag a box on the map over exactly this many squares of the picture:")}{" "}
            <span className="stepper">
              <button onClick={() => onCells(Math.max(1, cells - 1))} aria-label={tr("Fewer")}>−</button>
              <input value={`${cells}×${cells}`} readOnly aria-label={tr("Squares in the box")} />
              <button onClick={() => onCells(Math.min(20, cells + 1))} aria-label={tr("More")}>+</button>
            </span>
          </p>
          <div className="gp-row">
            <label>{tr("Squares across")}
              <input
                className="input num"
                inputMode="decimal"
                value={typed ?? String(Math.round(across * 100) / 100)}
                onChange={(e) => {
                  setTyped(e.target.value);
                  const n = Number(e.target.value.replace(",", "."));
                  if (n >= 1 && width / n >= 4) onDraft({ grid_size: width / n });
                }}
                onBlur={() => setTyped(null)}
              />
            </label>
            <label>{tr("Colour")}
              <input type="color" value={draft.grid_color || "#000000"} onChange={(e) => onDraft({ grid_color: e.target.value })} />
            </label>
            <span className="gp-nudge" role="group" aria-label={tr("Move the squares")}>
              <button className="icon-btn" onClick={() => nudge(-1, 0)} aria-label={tr("Left")}>←</button>
              <button className="icon-btn" onClick={() => nudge(0, -1)} aria-label={tr("Up")}>↑</button>
              <button className="icon-btn" onClick={() => nudge(0, 1)} aria-label={tr("Down")}>↓</button>
              <button className="icon-btn" onClick={() => nudge(1, 0)} aria-label={tr("Right")}>→</button>
            </span>
          </div>
        </>
      ) : (
        <p className="muted small" style={{ margin: "0 0 8px" }}>{tr("Tokens move freely, without snapping to squares.")}</p>
      )}
      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 8 }}>
        <button className="btn btn-sm" onClick={onCancel}>{tr("Cancel")}</button>
        <button className="btn btn-sm btn-primary" onClick={onSave}>{tr("Save")}</button>
      </div>
    </div>
  );
}
