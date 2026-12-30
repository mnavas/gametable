# Changelog

## 0.6.0 — 2026-12-29 · Looking after the server

For whoever runs a GameTable that several DMs share. Your campaigns stay.

**How to update.** From 0.5.0, `./gametable update`. From 0.4.1 or older, follow the steps in 0.5.0 below.

- **DMs and space**, in Your house: how full the computer is, each DM's last visit and size, and for each campaign
  when it was last played and opened. Order by longest away or most space.
- **A limit for each DM**: 2 GB unless you change it, for everybody or for one. Whoever is already over it keeps
  everything, and can't add pictures until there is room. The person who runs the house has no limit.
- **Save a copy** of a campaign nobody uses, then **Remove** it. Its DM is told the next time they come.
- DMs see what each campaign takes, and how much room is left when they pass half.
- With less than 1 GB free, GameTable stops taking pictures: a full disk would stop the database, and every game.

### Fixed
- **Deleting a map, a handout or a creature, or changing a picture, left the file on the disk for good.** Now it goes.
  Old ones are counted in Your house, with a button to clean them up.
- An import could write the same picture thousands of times, and a failed import left its pictures behind.

## 0.5.0 — 2026-12-29 · The table is the TV

For playing in the same room: at home, or in a tavern with many tables. In English and Spanish.

**How to update.** `./gametable update` was broken in 0.4.1: it stopped with a `NameError`. This once, get
the new files by hand first. Your campaigns stay.

- Installed with Git: `git pull && ./gametable update`
- Mac, with the one-line install: in the folder that contains `gametable-main`, run
  `curl -fsSL https://github.com/mnavas/gametable/archive/main.tar.gz | tar xz && cd gametable-main && ./gametable update`
- Windows, with the ZIP: download it again and extract it **over the same folder**, replacing the files.
  Then, in that folder, `gametable update`. Your settings (`.env`) are not in the ZIP, so they stay.

From this version on, `./gametable update` works, and makes a backup first.

### The TV
- **📺 Table screen.** Open `/tv` on any screen, type its code in your campaign, and it shows the map as
  the players know it, the turn order, the last roll, your handouts and a QR code to join.
- **For miniatures**: squares exactly one inch wide, checked with a ruler. Or one area, or everything explored.
- Take the heroes' tokens off it, turn it, or make it go black for a surprise.

### Taverns and clubs
- **Your house**: its name, and who can be a DM: with a code, with your approval, anybody, or only you.
- **Tavern mode** (off unless you turn it on): DMs ask you for a table, for their own party or open to
  players, and nobody enters until you accept. Reserve a table for a DM, trust one, pause one, close a
  table, and see how many each DM ran.
- **Tables tonight** (`/tonight`): the tables that take new players, for phones and a TV by the door, with a
  poster to print.

### For the DM
- **Ready to play**: start an included adventure with one click, and share your own with the other DMs here.
- **The Sunless Shrine in Spanish**, and its grid now lines up with the picture.
- **▦ Grid**: drag a box over a few squares of your map and the grid fits.
- **Tablets**: the side panels become drawers, and you can pinch to zoom.

### Safer
- **Monsters waiting in the fog were sent to the players' browsers**, where somebody curious could find
  them. Now a token leaves the server only when players can see it.
- Repeated wrong passwords have to wait. Changing your password signs out your other devices.
- Only one port (3000) is open to your network. The API and the database answer only on this computer.

### Running it
- `./gametable backup`, `restore` and `password`.
- It starts again by itself after a restart, and the web page is the fast, finished build.
- If you had put it online with `NEXT_PUBLIC_API_URL`: that setting is gone. Point your proxy at port 3000 only.
- After this update everybody's old page needs one reload.

## 0.4.2 — 2026-12-29 · Security

**Update now** (see 0.5.0 for how). Your campaigns stay.

- **Anyone who could open the web page could run commands on its server**, without signing in
  ([GHSA-9qr9-h5gf-34mp](https://github.com/advisories/GHSA-9qr9-h5gf-34mp), in the Next.js version
  GameTable used). Next.js and React are now current, with no known holes.

## 0.4.1 — 2026-12-29 · Security

**Update now**: `./gametable update`, or `git pull && docker compose up -d --build`. Your campaigns stay.

- **The database answered to the whole network, with the password printed in `.env.example`.** Anyone on
  the same Wi-Fi could read and change every campaign and account. Now it opens only on this computer.

## 0.4.0 — 2026-12-25 · Fights

Turn order, health and conditions, pings, and dice you can roll straight off a card.

### For the DM
- **⚔ Combat tracker.** Press ⚔ on the map's tool rail. The party and every token players
  can see start ticked; tick hidden monsters to bring them in. Type initiative, roll it
  with 🎲, or **Roll for everyone but the players**, and leave the players' blank so they
  roll their own. Add turns that aren't tokens (a lair action, a collapsing ceiling).
- **The turn strip** sits on top of the map: whose turn it is in gold, the round, and each
  creature's initiative. **N** for the next turn (**Shift+N** back), a new round when it
  wraps. Click a chip to select that token. ✎ edits the order mid-fight; ✕ ends the fight
  (undoable).
- **Hidden monsters stay secret in the order.** Players never see a hidden token's entry
  (or one you tick "Hide"). When one of them acts, players just see "The DM" taking a turn.
- **Health and conditions** on every token: the token panel has HP / max, a damage-or-heal
  box, and condition chips (Prone, Poisoned, Concentrating… or type your own). Tokens show
  a health bar and condition badges on the map.
- **A monster's health is yours.** Players see conditions on any token they can see, but
  hit points only on the party's own tokens.

### For players
- **The turn order** appears at the top of your map when a fight starts. If your character
  is in it, **🎲 Roll initiative** rolls d20 + your bonus (remembered for next time), in the
  open, and puts you in your place.
- **"⚔ Your turn!"** flashes when it's you, and your phone buzzes.
- **Your character's health and conditions** sit in the side panel (the Dice tab on a
  phone): set max HP once, then type a number and press **Damage** or **Heal**.

### Everyone
- **Ping the map:** **Alt+click** (or **press and hold** on a touch screen) drops rings in your
  colour with your name. The DM's **Shift+Alt+click** is "look here": it moves every
  player's view to that spot.
- **Dice on cards roll.** A card that says `1d6 + 1` shows it as a 🎲 button: tap it to
  roll in the open, labelled with the card ("Rising-sun mace · Damage").

### Also
- Health and conditions travel in exported bundles. A fight in progress doesn't.

## 0.3.0 — 2026-12-25 · Cards

Items, quests, spells and clues you can hand around the table.

### For the DM
- **A Cards tab** in the library. Make a card with one click on its kind (🎁 Item,
  📜 Quest, ✨ Spell, 🔍 Clue, 🃏 Other): a title, a short line under it, a description,
  art, and details like *Damage* or *Reward*, with suggestions for each kind.
- **Secrets on a card.** Lock 🔒 any detail (a selling price, the curse, what the clue
  really points to) and add **DM notes**. Locked parts never leave the server for a player.
  The editor's **As players see it** preview shows exactly what they get.
- **Where a card is:** in **your deck** (only you see it), on the **party table** (every
  player sees it and can take it), or in a **character's pack** (that player sees it).
  Put a card on the table straight from the list with **👥 Table**, or give it to a
  character from the editor. Moves and deletes can be undone. **Duplicate** makes a
  second potion.
- **You hear what players do:** "Pip took the ring", "Pip gave the potion to Orin".

### For players
- **A 🃏 Cards tab**: your character's pack, and the party table. Take a card from the
  table, give one you carry to another character, put it back on the table, or hand a
  used-up potion back to the DM. A toast tells you when the DM gives you something or
  puts something new on the table.
- **Make your own cards** for spells, abilities and gear. They start in your pack; only
  you (and the DM) see them until you share them.

### Also
- **The Sunless Shrine** comes with a deck: the quest is on the party table, and every
  treasure waits in the DM's deck with its selling price locked.
- Cards travel in campaign exports (`cards` in `bundle.json`; see `docs/BUNDLE_FORMAT.md`).
- Removing a character puts what they carried on the party table.
- Toasts on a phone use the whole width.
- The player briefing in The Sunless Shrine no longer mentions secret rolls, which
  players don't have since 0.2.5.

## 0.2.6 — 2026-12-18 · Startup links

- When the web app is ready, its log prints **On this computer** (`http://localhost:3000`)
  and **On your network** (`http://<HOST_LAN_IP>:3000`) — the link to give players. Next's
  own "Network:" line shows the container's address, which other devices can't open. The
  port follows `WEB_PORT`.

## 0.2.5 — 2026-12-17 · Players roll in the open

- The **🤫 Secret** toggle is gone from the player view; the DM keeps it. The server now
  records every player roll as public, whatever the request says.

## 0.2.4 — 2026-12-17 · Phone fixes

- **Players' token art went missing on phones.** The character picker loads each hero's
  picture as a plain image; the map then asked for the same picture in CORS mode, and the
  browser refused its cached copy. Heroes showed as plain coloured discs. The map no longer
  uses CORS mode for pictures (it never reads pixels back).
- **"InvalidStateError: drawImage" when opening the Dice tab on a phone.** The hidden map
  shrank to 0×0 and still tried to draw its fog layer. The map now skips drawing while hidden.

## 0.2.3 — 2026-12-17 · Play from any device

### Invite players
- **Links that work on other devices.** "Players join from" chooses between
  **📶 Other devices** (default) and **💻 This computer only** (localhost, with a warning).
  The address box takes a home-network IP, a hostname (`mypc.local`) or an online address
  (`https://game.example.com`).
  - **Find it** fills in this computer's address: from `HOST_LAN_IP` in `.env`, or detected
    when the API isn't in Docker, or from the browser.
  - Every address is **checked**: GameTable says whether the page and the API answer there.
  - **Save** remembers the address for future invites.
- **QR code.** Scan to join; **Show it big** opens a full-screen version for the table.

### Network
- A page opened at a home-network address or hostname talks to the API on that same
  host, so phones work with the default `NEXT_PUBLIC_API_URL=http://localhost:8001`.
  A public API address is used as is.
- The API accepts requests from home-network addresses (192.168.x, 10.x, 172.16–31.x,
  `*.local`) as well as `CORS_ORIGINS` (`CORS_ALLOW_LAN=false` turns that off).
- New `GET /network/addresses` and `HOST_LAN_IP` setting (passed through Docker Compose).

### Player view on phones
- On narrow screens the map takes the whole screen; your name, who's at the table and the
  dice move to a **🎲 Dice** tab, with a dot when someone rolls. The header wraps instead of
  running off the screen.

## 0.2.2 — 2026-12-17 · Dice builder, fog that keeps its secrets

### Dice
- **Build, then roll.** Clicking a die now adds it to the roll instead of rolling at once;
  a count badge shows how many. Right-click or Shift-click takes one away. A tray shows the
  dice as pictures, and clicking one there removes it. **🎲 Roll** (or Enter) rolls.
- **Dice pictures.** Each die has its own shape and colour (d4 triangle … d20 icosahedron),
  used on the buttons, in the tray, on saved rolls and next to every result in the log.
- **Bonus stepper.** − / + buttons, or click the number and type it (↑ / ↓ work too).
- **Mixed formulas.** The roller accepts several dice groups and numbers:
  `2d20 + 1d6 - 1d4 + 3`, `d8`, `d%`. Typed and built formulas stay in sync. The log shows
  each group's rolls separately.
- **Saved rolls.** ☆ Save a roll with a name ("Sword attack", "Sword damage"). Saved rolls
  sit at the top of the panel: click to load and tweak, ▶ to roll at once, ✕ to remove
  (with Undo). They're kept in the browser, one list per character (players) or campaign (DM).
  The name is sent with the roll and shown in everyone's log.
- API: roll requests take an optional `label`; the roll's `detail` gains `groups` and
  `label`. The old `rolls` / `modifier` / `count` / `sides` keys are still there.

### Map
- **Players' view is framed on what's been revealed,** not the whole map, and fog now runs
  past the map's edges. Players can't tell how big the hidden map is, even zoomed out.
  When the DM reveals more, the player view widens to include it, unless the player has
  moved the camera. **0** frames everything explored.

## 0.2.1 — 2026-12-16 · The Sunless Shrine, ready for the new UI

### Adventure
- **Playable pre-gens.** The four heroes had no character sheets. Each now has a full
  2nd-level sheet (SRD 5.1 only) on their token. Players click their own token to read it,
  and the token art doubles as their portrait. Races match the art: human fighter, human
  Life cleric, lightfoot halfling rogue, tiefling Evocation wizard.
- **One name per hero.** Seat, creature and token used to say "Brakka, the Fighter",
  "Fighter (pre-gen)" and "Fighter". They now all use the hero's name. This also stops a
  duplicate seat being created when a pre-gen is placed again, since seats are matched by name.
- **Player briefing.** A new public note, "The Job — read this first", gives the hook and a
  how-to-play list. Before, the only note players saw was the licence.
- **DM notes rewritten for the new UI.** "① Start Here" has a 5-minute pre-session checklist,
  and every area note opens with a **▶ IN GAMETABLE** line: what to reveal (R) and which
  tokens to show (H).
- **The Keeper's unmasking is one click.** The secret art also ships as an unshown handout,
  "Under the Hood" (Images → Show).
- Map fixes: the starting reveal covers the whole entrance stair, the 2×2 spider sits on the
  grid, the Keeper no longer covers the room's "5", and PC token colours match their seats.
- README: a 5-step quick start and a table of the heroes.

### Tools
- `python -m app.bundle pack` skips `__pycache__/`, `.pyc` and hidden files. The old
  zip had a stray `.pyc` in it.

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
