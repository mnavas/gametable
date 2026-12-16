# Changelog

## 0.2.0 — 2026-12-16 · UX redesign

A pass over every screen, following the shared UX principles (one main action per
screen, feedback for every action, real empty/error states, undo for destructive steps,
shortcuts for experts).

### Fixed
- **Revealed fog erased the map.** Reveal holes were cut with `destination-out` on the
  same canvas as the map, so players saw black where a room had been revealed (the DM
  view had the same black patches). Fog now renders on its own layer.
- **"Hide" fog never reached players.** The `hide` op was stored separately and never sent
  to player clients. The server now subtracts the covered rectangle from the revealed set
  (`backend/app/fog.py`), so the stored state is exactly what players see. Older maps with
  stored "hidden" shapes are folded in on their next fog change.
- **Every "Share link" click minted a new link.** The invite popover reuses the current
  link; **Replace link…** revokes it and makes a new one.
- Clicking a token silently toggled it hidden from players — easy to do by accident.
  Clicking now selects; hiding is an explicit button / **H**.
- Players' character claims were recorded as "Player" because the name field came after
  the picker. The picker now asks for a name first, and the name is remembered.
- Player tokens showed two-letter discs instead of their art.
- Closing the creature or note editor (click outside) discarded edits without asking.
- Deleting a creature or note happened instantly with no confirmation or undo.
- Validation errors from the API were shown as raw JSON.
- The canvas was blurry on HiDPI screens and could scroll the page while zooming.

### Changed — DM session
- One window with clear zones: top bar (campaign, **Players see …** status, live
  connection dot, player count, **Invite players**), a tabbed library
  (Creatures / Maps / Images / Notes), the table, and an **At the table + Dice** panel.
- Tool rail on the map: **Select (V)**, **Reveal (R)**, **Cover (C)**, **Undo** — with an
  options bar (Reveal all / Cover all / Done) only while a fog tool is active.
- **Selected-token panel:** hide/show (H), resize ([ ]), edit creature (E), remove (Del).
- **Drag creatures from the library onto the map**; drop map images onto the table.
- Tokens snap to the grid (Alt to place freely); hover shows a name label.
- **Undo** (Ctrl+Z and toast buttons) for fog changes, token moves, hide/show, token
  removal and note deletion.
- Map opens fitted to the screen, with zoom controls (+ / − / 0).
- At the table merges presence and characters: who claimed what, online or away, **Free**.
- `?` opens a keyboard-shortcut sheet.

### Changed — player view
- Top bar with Map / Handout / Notes tabs (with "new" dots), live connection dot and
  your character button; toasts when the DM shows a handout, shares a note or switches map.
- Your token gets a green ring and a hint ("Drag Fighter to move"); clear waiting,
  bad-link and can't-reach-server screens.
- The DM freeing your character is detected and explained.

### Changed — everywhere
- Shared design system (`web/app/globals.css`): dark surfaces, one indigo accent (the
  portfolio colour), red only for destructive actions, amber for the DM.
- Dice: one-click quick dice, latest roll shown large, natural 20 / natural 1 colours,
  a clear **🤫 Secret** toggle, and a readable error for bad formulas.
- Campaigns page: empty state offering the free one-shot (**Add The Sunless Shrine**) or
  a bundle drop zone; drop a `.zip` anywhere to import; delete with confirmation.
- New sign-in / register screens; app icon (`web/app/icon.svg`).

### API
- `POST /maps/{id}/fog` gains op `set` (`shape: {"revealed": [...]}`) — used by undo.
- `hide` now subtracts from the revealed rects instead of storing a separate list.
