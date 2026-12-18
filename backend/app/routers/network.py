"""Where can other devices reach this GameTable? Used for share links."""
from __future__ import annotations

import os
import socket

from fastapi import APIRouter, Depends

from ..config import settings
from ..deps import get_current_user

router = APIRouter(prefix="/network", tags=["network"])

# Origins on a private network: 10/8, 172.16/12, 192.168/16, *.local mDNS names, loopback.
LAN_ORIGIN_RE = (
    r"^https?://("
    r"localhost|127\.0\.0\.1|"
    r"10\.\d{1,3}\.\d{1,3}\.\d{1,3}|"
    r"192\.168\.\d{1,3}\.\d{1,3}|"
    r"172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|"
    r"[a-z0-9-]+\.local"
    r")(:\d+)?$"
)


def in_docker() -> bool:
    return os.path.exists("/.dockerenv")


def detect_lan_ip() -> str | None:
    """The address this machine would use to reach the network (no packet is sent)."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.254.254.254", 1))
            ip = s.getsockname()[0]
        return None if ip.startswith("127.") else ip
    except OSError:
        return None


@router.get("/addresses")
def addresses(user=Depends(get_current_user)) -> dict:
    """Candidate addresses for share links. Inside Docker the container's own address
    is useless to phones, so only HOST_LAN_IP from .env counts there."""
    found = [a.strip() for a in settings.host_lan_ip.split(",") if a.strip()]
    source = "env" if found else None
    if not found and not in_docker():
        ip = detect_lan_ip()
        if ip:
            found, source = [ip], "detected"
    return {"addresses": found, "source": source, "in_docker": in_docker()}
