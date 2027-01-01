#!/usr/bin/env python3
"""GameTable CLI — install, start, stop, update, and manage your server."""

import getpass
import os
import platform
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

# ── Colors ────────────────────────────────────────────────────────────────────

def _cmd():
    """Returns the right command prefix for the current platform."""
    return "gametable" if platform.system() == "Windows" else "./gametable"

def _supports_color():
    if platform.system() == "Windows":
        try:
            import ctypes
            ctypes.windll.kernel32.SetConsoleMode(
                ctypes.windll.kernel32.GetStdHandle(-11), 7)
            return True
        except Exception:
            return False
    return sys.stdout.isatty()

_COLOR = _supports_color()

for _stream in (sys.stdout, sys.stderr):          # ✓ and accents, also when Windows redirects the output
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

def _c(text, code): return f"\033[{code}m{text}\033[0m" if _COLOR else text
def green(t):  return _c(t, "32")
def yellow(t): return _c(t, "33")
def red(t):    return _c(t, "31")
def cyan(t):   return _c(t, "36")
def bold(t):   return _c(t, "1")
def dim(t):    return _c(t, "2")

def ok(msg):     print(green("✓ ") + msg)
def warn(msg):   print(yellow("⚠ ") + msg)
def err(msg):    print(red("✗ ") + msg)
def info(msg):   print(cyan("→ ") + msg)
def step(n, msg): print(f"\n{bold(str(n) + '.')} {msg}")

# ── Helpers ───────────────────────────────────────────────────────────────────

HERE = Path(__file__).parent.resolve()

# Files are always UTF-8 with Unix line endings: Windows would otherwise use its own.
def _read(path) -> str:
    return path.read_text(encoding="utf-8")

def _write(path, text: str):
    path.write_bytes(text.encode("utf-8"))

def run(cmd, check=True):
    subprocess.run(cmd, shell=True, check=check, cwd=HERE)

def run_ok(cmd):
    r = subprocess.run(cmd, shell=True, capture_output=True, cwd=HERE)
    return r.returncode == 0

def ask_password(prompt):
    while True:
        pw = getpass.getpass(f"  {prompt}: ")
        if len(pw) < 8:
            warn("  Password must be at least 8 characters.")
            continue
        pw2 = getpass.getpass("  Confirm: ")
        if pw != pw2:
            warn("  Passwords do not match, try again.")
            continue
        return pw

def ask_yes(prompt, default=True):
    suffix = "[Y/n]" if default else "[y/N]"
    val = input(f"  {prompt} {suffix} ").strip().lower()
    return (val in ("y", "yes")) if val else default

# ── Docker ────────────────────────────────────────────────────────────────────

def ensure_docker():
    if not run_ok("docker --version"):
        err("Docker is not installed.")
        sys_name = platform.system()
        if sys_name == "Linux":
            if ask_yes("Install Docker now?"):
                info("Running the official Docker install script…")
                run("curl -fsSL https://get.docker.com | sh")
                user = os.environ.get("USER", "")
                if user:
                    run(f"sudo usermod -aG docker {user}", check=False)
                ok("Docker installed.")
                print("  " + dim(f"You may need to log out and back in, then run: {_cmd()} install"))
                sys.exit(0)
        else:
            print(f"  Download Docker Desktop: {cyan('https://www.docker.com/products/docker-desktop/')}")
        sys.exit(1)

    if not run_ok("docker info"):
        err("Docker is installed but not running.")
        if platform.system() == "Linux":
            if ask_yes("Start Docker now?"):
                run("sudo systemctl start docker", check=False)
                time.sleep(2)
                if not run_ok("docker info"):
                    err("Could not start Docker. Try: sudo systemctl start docker")
                    sys.exit(1)
                ok("Docker started.")
                return
        else:
            print("  Please open Docker Desktop and wait for it to start, then try again.")
        sys.exit(1)

    if not run_ok("docker compose version"):
        err("Docker Compose plugin not found. Please update Docker Desktop.")
        sys.exit(1)

    ok("Docker is ready.")

# ── Git ───────────────────────────────────────────────────────────────────────

def ensure_git():
    if run_ok("git --version"):
        ok("Git is ready.")
        return
    err("Git is not installed.")
    if platform.system() == "Linux":
        if ask_yes("Install Git now?"):
            if run_ok("which apt-get"):
                run("sudo apt-get install -y git")
            elif run_ok("which yum"):
                run("sudo yum install -y git")
            else:
                print(f"  Install Git from: {cyan('https://git-scm.com/downloads')}")
                sys.exit(1)
            ok("Git installed.")
            return
    else:
        print(f"  Install Git from: {cyan('https://git-scm.com/downloads')}")
    sys.exit(1)

def _get_latest():
    """Bring this folder up to date: with git if it was cloned, else by download."""
    if (HERE / ".git").exists():
        ensure_git()
        run("git pull origin main")
        return
    info("Downloading the latest version…")
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / "latest.tar.gz"
        subprocess.run(["curl", "-fsSL", "-o", str(file),
                        "https://github.com/mnavas/gametable/archive/refs/heads/main.tar.gz"], check=True)
        with tarfile.open(file) as t:
            t.extractall(tmp)
        new = next(p for p in Path(tmp).iterdir() if p.is_dir())
        shutil.copytree(new, HERE, dirs_exist_ok=True)   # your settings and data are not in it

# ── Network ───────────────────────────────────────────────────────────────────

def get_local_ips():
    """This computer's addresses on the home network, best first.

    The address of the default route comes first. Loopback addresses are
    dropped — including 127.0.1.1, which Debian/Ubuntu map the hostname to and
    which no other device can reach.
    """
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0)
        s.connect(("10.254.254.254", 1))
        ips.append(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.append(info[4][0])
    except Exception:
        pass
    seen = []
    for ip in ips:
        if ip.startswith("127.") or ip in seen:
            continue
        seen.append(ip)
    return seen


def port_free(port: int) -> bool:
    """True if nothing on this computer is listening on the port."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.3)
        return s.connect_ex(("127.0.0.1", port)) != 0


def pick_port(name: str, default: int, taken=()) -> int:
    """The default port, or the next free one if another app already uses it."""
    port = default
    while port in taken or not port_free(port):
        port += 1
    if port != default:
        warn(f"Port {default} is in use by another app; {name} will use {bold(str(port))}.")
    return port


def _env_value(key: str) -> str:
    val = ""
    if (HERE / ".env").exists():
        for line in _read(HERE / ".env").splitlines():
            if line.startswith(f"{key}="):
                val = line[len(key) + 1:].strip()
    return val


def _set(text: str, key: str, value) -> str:
    """Set KEY=value in the .env text, also where the example has it commented out."""
    new, n = re.subn(rf"^(# )?{key}=.*$", f"{key}={value}", text, count=1, flags=re.MULTILINE)
    return new if n else text.rstrip("\n") + f"\n{key}={value}\n"


def print_addresses():
    """The two links people need: this computer, and the players' devices."""
    port = _env_value("WEB_PORT") or "3000"
    ips = get_local_ips()
    print(f"  On this computer:  {cyan(f'http://localhost:{port}')}")
    if ips:
        print(f"  On your network:   {cyan(f'http://{ips[0]}:{port}')}   {dim('players: phones, tablets, laptops')}")
    else:
        print(dim("  No network address found, so other devices can't reach this computer right now."))


def wait_until_ready():
    port = _env_value("WEB_PORT") or "3000"
    info("Waiting for GameTable to answer…")
    for _ in range(120):
        try:
            with urllib.request.urlopen(f"http://localhost:{port}", timeout=3):
                return
        except urllib.error.HTTPError:
            return
        except OSError:
            time.sleep(1)
    warn(f"It is taking longer than usual. See what it is doing with {bold(_cmd() + ' logs')}")


def compose_up():
    """Start the containers, telling the web container this computer's network
    address so its log can show the link for other devices."""
    ips = get_local_ips()
    if ips:
        os.environ.setdefault("HOST_LAN_IP", ips[0])
    run("docker compose up -d")

# ── Commands ──────────────────────────────────────────────────────────────────

def cmd_install():
    print(f"\n{bold('GameTable — Installation')}\n")

    env_file = HERE / ".env"
    if env_file.exists():
        ok("GameTable is already set up.")
        print("  Run " + bold(f"{_cmd()} start") + "   to start it.")
        return

    step(1, "Checking Docker…")
    ensure_docker()

    step(2, "Writing the settings…")
    web = pick_port("the web page", 3000)
    api = pick_port("the server", 8001, taken=(web,))
    db = pick_port("the database", 5433, taken=(web, api))
    text = _read(HERE / ".env.example")
    for key, value in {
        "JWT_SECRET": secrets.token_hex(32), "POSTGRES_PASSWORD": secrets.token_hex(16), "WEB_PORT": web, "API_PORT": api, "DB_PORT": db,
        "HOST_LAN_IP": (get_local_ips() or [""])[0],
    }.items():
        text = _set(text, key, value)
    _write(env_file, text)
    ok("Saved in .env, with new secret keys. Keep that file private.")

    step(3, "Building and starting GameTable…")
    print(f"  {dim('The first time downloads what it needs: a few minutes.')}")
    run("docker compose up -d --build")
    wait_until_ready()

    print()
    ok(bold("GameTable is running!"))
    print()
    print_addresses()
    print()
    print("  Open it and create your account: the first one becomes the administrator.")
    print()


def cmd_start():
    _check_installed()
    info("Starting GameTable…")
    compose_up()
    ok("GameTable started.")
    _print_urls()


def cmd_stop():
    info("Stopping GameTable…")
    run("docker compose down")
    ok("GameTable stopped.")


def cmd_restart():
    _check_installed()
    info("Restarting GameTable…")
    run("docker compose restart")
    ok("GameTable restarted.")
    _print_urls()


def cmd_logs():
    run("docker compose logs -f", check=False)


def cmd_status():
    run("docker compose ps")


BACKUPS = HERE / "backups"


def _compose(*args, **kw):
    """docker compose without a shell, so data can go in and out untouched."""
    if "input" not in kw:
        kw.setdefault("stdin", subprocess.DEVNULL)      # else Docker swallows what the person types next
    return subprocess.run(["docker", "compose", *args], cwd=HERE, **kw)


def _need_running():
    if _compose("exec", "-T", "db", "pg_isready", *_db(),
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        err("The server isn't running.")
        print("  Run " + bold(f"{_cmd()} start") + " first.")
        sys.exit(1)


def _db():
    return ["-U", _env_value("POSTGRES_USER") or "gametable", "-d", _env_value("POSTGRES_DB") or "gametable"]


def _complete(sql) -> bool:
    with open(sql, "rb") as f:
        f.seek(max(0, sql.stat().st_size - 2000))
        return b"PostgreSQL database dump complete" in f.read()


def make_backup(label="") -> Path:
    """Everything in one file: accounts, campaigns, maps, characters, cards and pictures."""
    BACKUPS.mkdir(exist_ok=True)
    out = BACKUPS / f"gametable-{time.strftime('%Y-%m-%d-%H%M%S')}{label}.tar.gz"
    part = out.with_suffix(".part")
    sql, media = BACKUPS / "db.sql.part", BACKUPS / "media.tar.part"
    try:
        with open(sql, "wb") as f:
            _compose("exec", "-T", "db", "pg_dump", *_db(), "--no-owner", stdout=f, check=True)
        with open(media, "wb") as f:
            _compose("exec", "-T", "api", "tar", "-C", "/media", "-cf", "-", ".", stdout=f, check=True)
        if not _complete(sql):
            raise RuntimeError("the database copy is incomplete")
        with tarfile.open(part, "w:gz") as t:
            t.add(sql, "db.sql")
            t.add(media, "media.tar")
        part.replace(out)
    except (subprocess.CalledProcessError, RuntimeError) as e:
        err(f"The backup failed: {e}")
        sys.exit(1)
    finally:
        for p in (sql, media, part):
            p.unlink(missing_ok=True)
    if os.name != "nt":
        out.chmod(0o600)
    return out


def _counts() -> str:
    q = ("select (select count(*) from campaigns) || ' campaigns, ' || (select count(*) from maps) || ' maps'")
    r = _compose("exec", "-T", "db", "psql", *_db(), "-Atc", q, capture_output=True, text=True)
    return r.stdout.strip() or "?"


def cmd_backup():
    _check_installed()
    _need_running()
    info("Saving a copy of everything…")
    out = make_backup()
    ok(f"Backup saved ({_counts()}, {out.stat().st_size / 1e6:.1f} MB):")
    print(f"  {bold(str(out))}")
    print("  " + dim("Keep a copy on another disk."))


def cmd_restore():
    _check_installed()
    files = sorted(BACKUPS.glob("gametable-*.tar.gz")) if BACKUPS.exists() else []
    if len(sys.argv) < 3:
        print(f"  Which one?  {bold(_cmd() + ' restore <file>')}\n")
        for f in files:
            print(f"    {f.relative_to(HERE)}")
        sys.exit(1)
    file = Path(sys.argv[2])
    if not file.exists():
        file = BACKUPS / Path(sys.argv[2]).name
    BACKUPS.mkdir(exist_ok=True)
    sql, media = BACKUPS / "restore.sql.part", BACKUPS / "restore.tar.part"
    try:
        try:
            with tarfile.open(file) as t:
                for name, part in (("db.sql", sql), ("media.tar", media)):
                    with open(part, "wb") as f:
                        shutil.copyfileobj(t.extractfile(name), f)
            with tarfile.open(media) as t:
                t.getmembers()
            if not _complete(sql):
                raise ValueError
        except (OSError, KeyError, ValueError, EOFError, AttributeError, tarfile.TarError):
            err("That isn't a complete GameTable backup. Nothing was changed.")
            sys.exit(1)
        _restore(file, sql, media)
    finally:
        sql.unlink(missing_ok=True)
        media.unlink(missing_ok=True)


def _restore(file, sql, media):
    _need_running()

    print(f"  Now here: {bold(_counts())}. It will be replaced with {bold(file.name)}.")
    if not ask_yes("Continue?", default=False):
        print("  Nothing was changed.")
        return
    safety = make_backup("-before-restore")
    ok(f"What you had is saved in {safety.relative_to(HERE)}")
    _compose("stop", "web", "api", check=True)
    # One transaction: it all goes in, or the database stays as it was.
    r = _compose("exec", "-T", "db", "psql", *_db(), "-q", "-1", "-v", "ON_ERROR_STOP=1",
                 input=b"SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;\n" + sql.read_bytes(),
                 stdout=subprocess.DEVNULL)
    if r.returncode:
        err("The backup could not be put back. The database is as it was.")
        compose_up()
        sys.exit(1)
    with open(media, "rb") as f:
        m = _compose("run", "--rm", "-T", "--no-deps", "api", "sh", "-c",
                     "find /media -mindepth 1 -delete && tar -C /media -xf -", stdin=f)
    compose_up()
    if m.returncode:
        err(f"The campaigns are back, but not the pictures. Try again, or go back with {safety.name}.")
        sys.exit(1)
    ok(bold(f"Restored: {_counts()}."))
    print("  Sign in with the email and password that were in use when the backup was made.")
    _print_urls()


def cmd_password():
    _check_installed()
    _need_running()
    email = input("  Email of the account: ").strip()
    password = ask_password("New password (min 8 chars)")
    r = _compose("exec", "-T", "api", "python", "-m", "app.reset_password", input=f"{email}\n{password}\n".encode())
    sys.exit(r.returncode)


def cmd_update():
    _check_installed()
    print(f"\n{bold('GameTable — Update')}\n")

    step(1, "Pulling latest version…")
    _get_latest()

    # From here on, the version just downloaded does the work.
    sys.exit(subprocess.run([sys.executable, str(HERE / "gametable.py"), "_finish-update"], cwd=HERE).returncode)


def cmd_finish_update():
    if not _compose("exec", "-T", "db", "pg_isready", *_db(), stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL).returncode:
        ok(f"Backup saved first: {make_backup('-before-update').relative_to(HERE)}")
    else:
        warn("The server is stopped, so no backup was made before updating.")

    step(2, "Rebuilding images…")
    run("docker compose build")

    step(3, "Restarting…")
    compose_up()

    print()
    ok(bold("GameTable updated and restarted."))
    _print_urls()


def cmd_hostname():
    print()
    print(bold("GameTable is reachable at:"))
    print()
    print_addresses()
    print()
    print(dim("  Share the network link with people on the same Wi-Fi or network."))
    print()


def cmd_help():
    print(f"""
{bold('GameTable')} — self-hosted virtual tabletop

{bold('USAGE')}
  ./gametable <command>        (Mac / Linux)
  gametable <command>          (Windows)

{bold('COMMANDS')}
  {green('install')}    First-time setup: checks Docker, writes the settings, starts the server
  {green('start')}      Start the server
  {green('stop')}       Stop the server
  {green('restart')}    Restart the server
  {green('logs')}       View live logs  (Ctrl+C to exit)
  {green('status')}     Show container status
  {green('update')}     Pull the latest version and restart (makes a backup first)
  {green('backup')}     Save everything (accounts, campaigns, maps, pictures) in one file
  {green('restore')}    Put a backup back
  {green('password')}   Set a new password for an account that is locked out
  {green('hostname')}   List all URLs where GameTable is reachable on the network
  {green('help')}       Show this message
""")

# ── Internal ──────────────────────────────────────────────────────────────────

def _check_installed():
    if not (HERE / ".env").exists():
        err("GameTable is not set up yet.")
        print("  Run " + bold(f"{_cmd()} install") + " first.")
        sys.exit(1)

def _print_urls():
    print()
    print_addresses()
    print()

# ── Entry point ───────────────────────────────────────────────────────────────

COMMANDS = {
    "install":  cmd_install,
    "start":    cmd_start,
    "stop":     cmd_stop,
    "restart":  cmd_restart,
    "logs":     cmd_logs,
    "status":   cmd_status,
    "update":   cmd_update,
    "backup":   cmd_backup,
    "restore":  cmd_restore,
    "password": cmd_password,
    "_finish-update": cmd_finish_update,
    "hostname": cmd_hostname,
    "help":     cmd_help,
    "-h":       cmd_help,
    "--help":   cmd_help,
}

def main():
    if len(sys.argv) < 2:
        cmd_help()
        sys.exit(0)
    cmd = sys.argv[1].lower()
    if cmd not in COMMANDS:
        err(f"Unknown command: {cmd}")
        print("  Run " + bold(f"{_cmd()} help") + " for available commands.")
        sys.exit(1)
    COMMANDS[cmd]()

if __name__ == "__main__":
    main()
