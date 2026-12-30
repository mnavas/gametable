# GameTable

**Your TV is the game table.** GameTable puts the map on a TV or projector as the heroes explore it, and
players join from their phones by scanning a code, with no account. It runs on your own computer, in a home, a game
tavern or a club, in English and Spanish.

**It is free, all of it.** Too many tools for the table come with a monthly bill, and this one doesn't: no paid
version, no subscription, no locked features.

![The TV during a fight](assets/site/tv-en.jpg)

**Website:** https://mnavas.github.io/gametable/ · [en español](https://mnavas.github.io/gametable/es/)

Built with D&D in mind, but no rules are built in: free-form stat blocks, any dice formula, any system.

## What it does

- **The TV**: everything explored, one area, or squares exactly one inch wide for miniatures.
- **The DM**, on a laptop or tablet: maps and fog, hidden monsters, notes, handouts, cards for loot and
  quests, turn order, health and conditions, dice in the open or in secret.
- **Players**, on their phones: their hero, dice, turn, pack and handouts.
- **The house**: approve who can be a DM. In **tavern mode**, nobody sits down until you accept the table.
  See who stopped coming and how much space each DM takes, set a limit, and save a copy before removing anything.
  [House and TV guide](docs/house-guide.md) · [en español](docs/es/guia-de-la-casa.md)
- **Secrets stay on the server**: hidden stats and monsters in the fog are never sent to players. (The map
  picture itself is, and the fog is drawn over it. Someone who digs in their browser can find it.)
- **A ready adventure**, The Sunless Shrine, in English and Spanish, with map, monsters, notes and four heroes.

![Tables tonight, for the TV by the door](assets/site/tonight-en.jpg)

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
`stop`, `status`, `logs`, `backup`, `restore`, `password` and `update` (Windows: without the `./`).

## The TV

Open the address it prints, with `/tv` at the end, on the TV. In your campaign press **📺 Table screen** and
type the code. The surest way is a computer on an HDMI cable: the browser inside some TVs is too old.

If phones can't connect, let port 3000 through the computer's firewall.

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
| **T** | Aim the table screen (TV) |
| **Alt** (while dragging) | Place a token without grid snap |
| **Esc** | Deselect / back to the Select tool |

## Documentation

- [House and TV guide](docs/house-guide.md) ([español](docs/es/guia-de-la-casa.md)): taverns, clubs, the TV, backups
- [DM guide](docs/dm-guide.md) and [player guide](docs/player-guide.md)
- [Installation](docs/installation.md): settings, internet, backups
- [Bundle format](docs/BUNDLE_FORMAT.md): write an adventure by hand
- [Architecture](docs/architecture.md) and [WebSocket protocol](docs/WEBSOCKET_PROTOCOL.md): for contributors
- [Changelog](CHANGELOG.md)

## Working on it

FastAPI, PostgreSQL and Next.js, in Docker.

```bash
cp .env.example .env
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build   # reloads as you edit
cd web && npm run lint && npm run typecheck                                 # lint also finds missing Spanish
python3 tools/build_site.py                                                 # the website
```

The API tests need a migrated PostgreSQL: see [the CI workflow](.github/workflows/ci.yml).

## Helping

Play it and [say what got in the way](https://github.com/mnavas/gametable/issues), show it to the place where you
play, or [add something](CONTRIBUTING.md): an adventure, a correction, code. If you feel like chipping in there is
[GitHub Sponsors](https://github.com/sponsors/mnavas), [PayPal](https://paypal.me/warionv), or the De Una QR on the
[website](https://mnavas.github.io/gametable/#support). Paying unlocks nothing.

Taverns and clubs that would rather not install it themselves can
[write to me](mailto:warionv@gmail.com?subject=GameTable): I can set it up, host it or help when something fails.

## License

[MIT](LICENSE). The included adventure is CC BY 4.0 and uses rules from the SRD 5.1 (CC BY 4.0): see its
[NOTICE](content/adventures/the-sunless-shrine/NOTICE.md).
