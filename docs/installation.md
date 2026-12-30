# Installation & Self-Hosting

GameTable runs on your own machine — a home server, a NAS, or a cheap VPS. All you
need is **Docker** and **Docker Compose**. One command brings up the database, the
API, and the web app.

---

## Requirements

- **Docker** 24+ and the **Docker Compose** plugin (`docker compose`, not the old
  `docker-compose`).
- A machine reachable by your players — your LAN for a home game, or a VPS with a
  public address / domain for playing over the internet.
- ~1 GB RAM free is plenty for a small group.

No Python, Node, or PostgreSQL install is needed on the host — it all runs in
containers.

---

## Quick start

**Windows 10 or 11**

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and open it once.
2. [Download the ZIP](https://github.com/mnavas/gametable/archive/refs/heads/main.zip), right-click it, choose **Extract All**, and put the folder where it can stay.
3. Double-click **install.bat**. If Windows says it protected your PC, click **More info**, then **Run anyway**.

**After that, on Windows:** open the folder, click its address bar, type `cmd` and press Enter. In the window that opens, type `gametable start` (it prints the address to open), `gametable stop` or `gametable update`. After restarting the computer, open Docker Desktop and type `gametable start` again.

**Mac or Linux, by hand** (or use the one-line install in the [README](../README.md)):

```bash
git clone https://github.com/mnavas/gametable.git
cd gametable
./gametable install             # checks Docker, writes .env with its own passwords, starts
```

It prints two addresses: one for this computer (http://localhost:3000) and one for phones, tablets and
the TV. The database is prepared by itself on every start.

Register the first account — **the first DM to register becomes the server admin.**

---

## Configuration (`.env`)

Copy `.env.example` to `.env` and adjust:

| Variable | What it does | Notes |
|---|---|---|
| `JWT_SECRET` | Signs DM sign-ins | `./gametable install` writes a random one |
| `POSTGRES_PASSWORD` | The database's password | Also random. Changing it later doesn't change it in a database that already exists |
| `WEB_PORT` | The one port people use | Default `3000` |
| `API_PORT`, `DB_PORT` | Only reachable from this computer | Default `8001`, `5433` |
| `HOST_LAN_IP` | This computer's address on your network | Used in links and QR codes |
| `ALLOW_REGISTRATION` | Where a new house starts: `open`, `invite` (house code) or `closed` | Afterwards you change it in **Your house** |

Generate a strong secret:

```bash
openssl rand -hex 32
```

---

## Playing over your LAN or the internet

Everything goes through **one port, 3000**: pages, pictures and the live connection.

- **Home or tavern network:** nothing to configure. If phones can't connect, let port 3000 through this
  computer's firewall, and check the Wi-Fi isn't a guest network that keeps devices apart.
- **Internet:** put a reverse proxy with HTTPS (Caddy, nginx, Traefik) in front of port 3000. It must
  pass WebSockets; Caddy does by itself. Then set who can create DM accounts in **Your house**.

---

## Everyday commands

```bash
./gametable start
./gametable stop          # keeps your data
./gametable status
./gametable logs
./gametable update        # makes a backup first
```

It starts again by itself with Docker after a restart of the computer. Someone who wants to do it by
hand can use `docker compose up -d --build`.

Your campaigns, maps, and uploaded images live in Docker volumes
(`postgres-data`, `media-data`) and survive restarts and rebuilds.

---

## Backups

```bash
./gametable backup                   # one file in backups/: accounts, campaigns, maps, pictures
./gametable restore <that file>      # asks first, and saves what you have now
```

Keep a copy on another disk.

---

## Troubleshooting

- **Phones can't open the link** — it must not say `localhost`. In **Invite players** choose **Other
  devices**, and let port 3000 through the firewall.
- **Someone forgot their password** — whoever runs the house gives them a new one in **Your house**. If
  that's you: `./gametable password`.
- **The TV says its browser is too old** — connect a computer by HDMI. See the
  [house and TV guide](house-guide.md).
- **Port already in use** — change `WEB_PORT` / `API_PORT` / `DB_PORT` in `.env`.
- **Migrations didn't run** — they run on API startup; check `docker compose logs api`.
  You can run them by hand with
  `docker compose exec api alembic upgrade head`.

Next: the [house and TV guide](house-guide.md), the [DM guide](dm-guide.md) to run your first session, and the
[player guide](player-guide.md) to share with your group.
