# GameTable

Self-hosted virtual tabletop (VTT) for tabletop RPGs — built with **D&D front and
center**, and system-agnostic enough to run just about any game (free-form stat blocks,
any dice formula, a grid scale you set — there's no rules engine in the way). In the
spirit of Owlbear Rodeo, but you run it on your own server. Each Dungeon Master gets an
account and keeps their campaigns, maps, creature library, notes, and gallery private.
Players join a campaign through a share link (no account needed), see the fog-obscured
map with live tokens, click tokens for public info, view handouts the DM pushes, and
roll dice in a shared log (publicly or silently).

![The DM's view of a session](assets/screenshots/dm-session.png)

**Website:** https://mnavas.github.io/gametable/ · **Docs:** [installation](docs/installation.md)
· [DM guide](docs/dm-guide.md) · [player guide](docs/player-guide.md) · [architecture](docs/architecture.md)

## Status

Working app. Backend (auth, campaigns, maps + fog, tokens, creatures with
public/hidden stats & images, notes, gallery handouts, share links, dice,
WebSocket snapshot + presence) and web client (DM dashboard, map canvas, creature
editor, player view) are built and tested; schema managed by Alembic.

## Stack

FastAPI + PostgreSQL + Next.js, in Docker (mirrors QuizBuilder). Realtime over
native FastAPI WebSockets; hidden-vs-public content enforced in the API serializer.

## Install

**Windows 10 or 11**

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and open it once.
2. [Download the ZIP](https://github.com/mnavas/gametable/archive/refs/heads/main.zip), right-click it, choose **Extract All**, and put the folder where it can stay.
3. Double-click **install.bat**. If Windows says it protected your PC, click **More info**, then **Run anyway**.

**After that, on Windows:** open the folder, click its address bar, type `cmd` and press Enter. In the window that opens, type `gametable start` (it prints the address to open), `gametable stop` or `gametable update`. After restarting the computer, open Docker Desktop and type `gametable start` again.

**Mac**

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and open it once. Then in Terminal:

```bash
curl -fsSL https://github.com/mnavas/gametable/archive/main.tar.gz | tar xz && cd gametable-main && ./gametable install
```

**Linux**

```bash
git clone https://github.com/mnavas/gametable.git
cd gametable
./gametable install
```

Python and Git are optional: without them the installer downloads what it needs. Afterwards, in this folder: `./gametable start`,
`stop`, `status`, `logs` and `update` (Windows: without the `./`).

## Getting started (dev)

```bash
cp .env.example .env          # Windows: copy .env.example .env   (then edit JWT_SECRET)
docker compose up --build     # db :5433, api :8001, web :3000
```

- API docs: http://localhost:8001/docs
- Web app: http://localhost:3000 — when it's ready the web container prints both links:

  ```
  GameTable is ready
  On this computer:  http://localhost:3000
  On your network:   http://192.168.1.20:3000   (players' phones, tablets, laptops)
  ```

  The network link appears once `HOST_LAN_IP` is set in `.env` (see below).
- First registered account becomes the server admin.

### Playing with phones and laptops at home

`localhost` only works on the computer running GameTable. In **Invite players**, choose
**📶 Other devices**: GameTable fills in this computer's home-network address
(e.g. `192.168.1.20`), checks that it answers, and gives you the link plus a **QR code**
players can scan. Docker can't see that address by itself, so either type it once and
press **Save**, or put it in `.env` so it's always found:

```bash
HOST_LAN_IP=192.168.1.20      # find it with: hostname -I   (Mac: ipconfig getifaddr en0)
```

Nothing else to configure: a page opened at that address talks to the API on the same
address, and the API accepts home-network addresses (192.168.x, 10.x, *.local). If a phone
can't connect, check your firewall lets in ports 3000 and 8001.

### Running it online

Point a hostname at your server (ideally behind a reverse proxy with HTTPS), then in `.env`:

```bash
NEXT_PUBLIC_API_URL=https://api.game.example.com   # the API's public address
CORS_ORIGINS=https://game.example.com              # the site's public address
```

Rebuild the web image after changing `NEXT_PUBLIC_API_URL` (it's baked in at build time).
In **Invite players**, type `https://game.example.com` as the address and Save.

The schema is managed by **Alembic**; `docker compose` runs `alembic upgrade head`
before the API starts. For a non-Docker run, apply migrations first:

```bash
cd backend
DATABASE_URL=postgresql+psycopg://gametable:gametable@localhost:5433/gametable \
  alembic upgrade head
```

## Layout

```
backend/            FastAPI service
  app/
    models.py       SQLAlchemy domain (users, campaigns, maps, tokens, creatures,
                    notes, gallery, seats, share_links, dice_rolls)
    schemas.py      Role-aware DTOs — *DM (full) vs *Public (player-safe)
    security.py     argon2 hashing, JWT, share tokens, dice roller
    deps.py         DM auth + share-token (player) access gates
    realtime.py     WebSocket hub — per-campaign fan-out + permission filter
    storage.py      Public vs protected (DM-only) media buckets
    bundle.py       Export/import a campaign as a .zip (+ `python -m app.bundle pack`)
    routers/        auth, campaigns, maps, tokens, creatures, bestiary, notes,
                    gallery, seats, player, uploads, ws, bundle
    alembic/        Database migrations
web/                Next.js (TypeScript) app
  lib/              api.ts, useWS.ts, types.ts
  components/       TableCanvas, DicePanel, CreatureEditor, NotesEditor,
                    BestiaryBrowser, ui (toasts, modal, shortcuts sheet)
  app/              login, register, campaigns/[id] (DM), play/[token] (player)
content/adventures/ Ready-to-import adventures (incl. a free CC BY 4.0 one-shot)
docs/               installation, dm-guide, player-guide, architecture, protocol, bundle format
index.html          Landing page (GitHub Pages)
```

## Highlights

- Self-hosted (Docker Compose / single box), multi-DM with secured login
- Campaigns → maps, tokens, reusable creatures/NPCs/players, notes, gallery
- Manual fog of war; players see only what the DM reveals
- Public vs DM-only (hidden) creature stats and notes, enforced server-side
- Shared **bestiary**: contribute a creature's public content for any DM to copy (hidden stats stay private)
- Player share link → player view (map mode + handout/gallery mode)
- Players **pick a character** from the shared link (taken ones lock out); they drag only their own token
- Shared dice roller with public and private/silent rolls: build a roll by clicking dice,
  a bonus stepper, mixed formulas (`2d6 + 1d4 + 3`), and named saved rolls ("Sword attack")
- **Cards** for items, quests, spells and clues: the DM hands them out (party table or a
  character's pack), players take and trade them and make their own; secret details like
  a selling price stay with the DM
- **Fights:** a turn order on top of the map (hidden monsters stay out of the players'
  copy), players roll their own initiative and get "Your turn!", HP and conditions on
  tokens (a monster's HP stays with the DM), pings and "look here", and dice on cards
  that roll with a tap
- Live WebSocket sync with server-side permission filtering
- **Export / import a campaign as a `.zip`** — build it at home, run it at the table
- A **free, ready-to-run one-shot** included (CC BY 4.0, SRD-only)

![A player's Cards tab: their pack and the party table](assets/screenshots/cards.png)

![A fight from a player's side: the turn order, "Your turn!", and their health in the side panel](assets/screenshots/combat.png)

## A free adventure, included

[`content/adventures/the-sunless-shrine/`](content/adventures/the-sunless-shrine) is a
complete **Dungeons & Dragons 5e one-shot** (four 2nd-level PCs, ~2–3 hours) with an
original battlemap, tokens, player handouts, SRD stat blocks, and full DM notes.
Import `content/adventures/the-sunless-shrine.zip` (**Campaigns → Import bundle**) and
run it. Text and art are **CC BY 4.0**; rules use the **SRD 5.1** under CC BY 4.0 —
see the adventure's [NOTICE](content/adventures/the-sunless-shrine/NOTICE.md).

## Keyboard shortcuts (DM view)

Press **?** in a session for the full sheet.

| Key | Action |
|---|---|
| **V** / **R** / **C** | Select & move · Reveal fog · Cover with fog |
| **H** | Hide / show the selected token to players |
| **Del** · **E** · **[ ]** | Remove · edit · resize the selected token |
| **Ctrl+Z** | Undo (fog, token moves, hide/show, removals, note deletes) |
| **+ / − / 0** | Zoom in · out · fit the map |
| **I** | Invite players (copy the table link) |
| **Alt** (while dragging) | Place a token without grid snap |
| **Esc** | Deselect / back to the Select tool |

## Documentation

- [Installation & self-hosting](docs/installation.md) — Docker, env, LAN/internet, backups
- [DM guide](docs/dm-guide.md) — run a session end to end
- [Player guide](docs/player-guide.md) — joining via the share link
- [Bundle format](docs/BUNDLE_FORMAT.md) — export/import, and how to author a `.zip` by hand
- [Changelog](CHANGELOG.md)
- [Architecture](docs/architecture.md) and [WebSocket protocol](docs/WEBSOCKET_PROTOCOL.md) — for contributors

## Support

GameTable is a free, open-source side project. If it helps your group, you can
support it via [GitHub Sponsors](https://github.com/sponsors/mnavas),
[PayPal](https://paypal.me/warionv), or the De Una QR on the
[website](https://mnavas.github.io/gametable/#support).

## License

[MIT](LICENSE).
