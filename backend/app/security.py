"""Password hashing (argon2), JWT issue/verify, share-token generation, dice."""
from __future__ import annotations

import re
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from .config import settings

_ph = PasswordHasher()


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _ph.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def create_access_token(subject: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": subject,
        "iat": now,
        "exp": now + timedelta(minutes=settings.jwt_expire_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> str | None:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        return payload.get("sub")
    except jwt.PyJWTError:
        return None


def generate_share_token() -> str:
    """URL-safe, unguessable token for a player share link."""
    return secrets.token_urlsafe(24)


# --- Dice ------------------------------------------------------------------

_TERM_RE = re.compile(r"([+-]?)\s*(?:(\d*)d(\d+|%)|(\d+))", re.IGNORECASE)
_MAX_DICE = 100
_MAX_SIDES = 1000
_MAX_TERMS = 20


class DiceError(ValueError):
    pass


def roll_formula(formula: str) -> dict:
    """Parse and roll a formula: dice groups and flat numbers joined by + or -.

    Examples: "1d20+5", "2d6+1d4-1", "d%" (= d100), "3d8 + 2d6 + 4".
    Returns a detail dict. ``groups`` lists each dice group with its rolls; the
    older keys (count, sides, rolls, modifier) stay for clients that predate it.
    """
    text = re.sub(r"\s*([+-])\s*", r"\1", formula.strip())
    if any(ch.isspace() for ch in text):
        raise DiceError(f"Unsupported dice formula: {formula!r}")
    if not text:
        raise DiceError("Empty dice formula")

    groups: list[dict] = []
    modifier = 0
    pos = 0
    for n, m in enumerate(_TERM_RE.finditer(text)):
        if m.start() != pos or (n > 0 and not m.group(1)):
            raise DiceError(f"Unsupported dice formula: {formula!r}")
        pos = m.end()
        sign = -1 if m.group(1) == "-" else 1
        if m.group(3):  # dice term
            count = int(m.group(2)) if m.group(2) else 1
            sides = 100 if m.group(3) == "%" else int(m.group(3))
            if not (1 <= count <= _MAX_DICE):
                raise DiceError(f"Dice count must be 1..{_MAX_DICE}")
            if not (2 <= sides <= _MAX_SIDES):
                raise DiceError(f"Dice sides must be 2..{_MAX_SIDES}")
            groups.append({"count": count, "sides": sides, "sign": sign,
                           "rolls": [secrets.randbelow(sides) + 1 for _ in range(count)]})
        else:
            modifier += sign * int(m.group(4))
        if n + 1 > _MAX_TERMS:
            raise DiceError(f"At most {_MAX_TERMS} terms in a formula")
    if pos != len(text) or not groups:
        raise DiceError(f"Unsupported dice formula: {formula!r}")
    if sum(g["count"] for g in groups) > _MAX_DICE:
        raise DiceError(f"At most {_MAX_DICE} dice per roll")

    total = modifier + sum(g["sign"] * sum(g["rolls"]) for g in groups)
    first = groups[0]
    return {
        "formula": formula.strip(),
        "groups": groups,
        "count": first["count"],
        "sides": first["sides"],
        "rolls": [r for g in groups for r in g["rolls"]],
        "modifier": modifier,
        "total": total,
    }
