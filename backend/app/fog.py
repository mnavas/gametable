"""Fog-of-war geometry.

Fog is stored as the set of *revealed* axis-aligned rectangles (map pixels):
``{"revealed": [{"type": "rect", "x", "y", "w", "h"}, ...], "hidden": []}``.

Covering an area again ("hide") subtracts the rectangle from every revealed
rectangle, so the stored state is always exactly what players may see — the
player payload is just ``revealed``, with nothing for the client to work out.
"""
from __future__ import annotations

import math

MIN_SIZE = 1.0  # drop slivers thinner than a pixel
MAX_SHAPES = 2000  # keep a runaway client from growing fog without bound


def clean_rect(shape: dict | None) -> dict | None:
    """Validate a client rect; returns a normalised rect or None."""
    if not isinstance(shape, dict) or shape.get("type", "rect") != "rect":
        return None
    try:
        x, y, w, h = (float(shape[k]) for k in ("x", "y", "w", "h"))
    except (KeyError, TypeError, ValueError):
        return None
    if not all(math.isfinite(v) for v in (x, y, w, h)):
        return None
    if w < 0:
        x, w = x + w, -w
    if h < 0:
        y, h = y + h, -h
    if w < MIN_SIZE or h < MIN_SIZE:
        return None
    return {"type": "rect", "x": x, "y": y, "w": w, "h": h}


def subtract(rect: dict, cut: dict) -> list[dict]:
    """``rect`` minus ``cut`` as up to four non-overlapping rects."""
    ax0, ay0, ax1, ay1 = rect["x"], rect["y"], rect["x"] + rect["w"], rect["y"] + rect["h"]
    bx0, by0, bx1, by1 = cut["x"], cut["y"], cut["x"] + cut["w"], cut["y"] + cut["h"]
    ix0, iy0, ix1, iy1 = max(ax0, bx0), max(ay0, by0), min(ax1, bx1), min(ay1, by1)
    if ix0 >= ix1 or iy0 >= iy1:
        return [rect]  # no overlap

    parts = [
        (ax0, ay0, ax1, iy0),  # top band
        (ax0, iy1, ax1, ay1),  # bottom band
        (ax0, iy0, ix0, iy1),  # left of the cut
        (ix1, iy0, ax1, iy1),  # right of the cut
    ]
    out = []
    for x0, y0, x1, y1 in parts:
        if x1 - x0 >= MIN_SIZE and y1 - y0 >= MIN_SIZE:
            out.append({"type": "rect", "x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0})
    return out


def cover(revealed: list[dict], cut: dict) -> list[dict]:
    """Remove ``cut`` from every revealed rect."""
    out: list[dict] = []
    for r in revealed:
        out.extend(subtract(r, cut) if r.get("type", "rect") == "rect" else [r])
    return out


def clean_list(shapes) -> list[dict]:
    """Validate a whole revealed list (used by the 'set' op / undo)."""
    if not isinstance(shapes, list):
        return []
    return [r for r in (clean_rect(s) for s in shapes[:MAX_SHAPES]) if r]
