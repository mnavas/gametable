"""DM accounts: create one, sign in, change your password."""
from __future__ import annotations

import secrets
import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..house import clean_code, get_house
from ..models import User
from ..schemas import LoginRequest, PasswordChange, TokenResponse, UserCreate, UserOut
from ..security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])

# Wrong tries per (what, address). After FREE_TRIES each new one must wait, a bit longer
# every time. In memory: one process serves the app, and a restart forgiving everybody is fine.
FREE_TRIES, MAX_WAIT = 6, 300
_failures: dict[tuple[str, str], tuple[int, float]] = {}


def caller(request: Request) -> str:
    # The web container passes the visitor's address on.
    seen = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
    return seen or (request.client.host if request.client else "")


def check_wait(key: tuple[str, str], free: int = FREE_TRIES) -> None:
    count, last = _failures.get(key, (0, 0.0))
    if count < free:
        return
    wait = round(last + min(MAX_WAIT, 15 * 2 ** min(count - free, 10)) - time.monotonic())
    if wait > 0:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, f"Too many wrong tries. Try again in {wait} seconds.",
                            headers={"Retry-After": str(wait)})


def failed(key: tuple[str, str]) -> None:
    now = time.monotonic()
    if len(_failures) > 5000:
        for k in [k for k, (_, last) in _failures.items() if now - last > MAX_WAIT]:
            del _failures[k]
    count, last = _failures.get(key, (0, now))
    _failures[key] = (1 if now - last > 2 * MAX_WAIT else count + 1, now)


@router.post("/register", response_model=TokenResponse | None, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, request: Request, db: Session = Depends(get_db)):
    """Answers null when the house has to approve the account first."""
    user_count = db.scalar(select(func.count()).select_from(User)) or 0

    # The first account is always allowed: the person who installed it.
    asks = False
    if user_count > 0:
        house = get_house(db)
        if house["registration"] == "closed":
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Ask the person who runs this GameTable for an account")
        asks = house["registration"] == "ask"
        if asks and (db.scalar(select(func.count()).select_from(User).where(User.status == "pending")) or 0) >= 100:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many people are waiting for an answer. Ask the house in person")
        if house["registration"] == "code":
            key = ("house code", caller(request))
            check_wait(key)
            if not secrets.compare_digest(clean_code(payload.code).encode(), clean_code(house["code"]).encode()):
                failed(key)
                raise HTTPException(status.HTTP_403_FORBIDDEN, "That isn't the house code. Ask the person who runs this GameTable")

    if db.scalar(select(User).where(User.email == payload.email.lower())):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")

    user = User(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        display_name=payload.display_name,
        is_admin=(user_count == 0),
        status="pending" if asks else "active",
        about=payload.about.strip(),
    )
    db.add(user)
    db.commit()
    if asks:
        return None
    db.refresh(user)
    return TokenResponse(access_token=create_access_token(str(user.id)), user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    key = (payload.email.lower(), caller(request))
    # The address can be made up, so an account also has a limit of its own, a generous
    # one: a prankster shouldn't be able to lock a DM out with a handful of tries.
    everywhere = (payload.email.lower(), "*")
    check_wait(key)
    check_wait(everywhere, free=50)
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if not user or not verify_password(payload.password, user.password_hash):
        failed(key)
        failed(everywhere)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    _failures.pop(key, None)
    _failures.pop(everywhere, None)
    if user.status == "pending":  # only after the right password: nobody else learns who asked
        raise HTTPException(status.HTTP_403_FORBIDDEN, "The house hasn't approved your account yet")
    return TokenResponse(access_token=create_access_token(str(user.id)), user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.post("/password", response_model=TokenResponse)
def change_password(payload: PasswordChange, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Your other devices have to sign in again; this one gets a new sign-in."""
    if not verify_password(payload.current, user.password_hash):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "That isn't your current password")
    user.password_hash = hash_password(payload.new)
    user.password_changed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)
    return TokenResponse(access_token=create_access_token(str(user.id)), user=UserOut.model_validate(user))
