"""Tavern mode: the house approves DMs and tables; nobody sits down before it says yes."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import pytest

from conftest import as_player, needs_db


def when(hours=1.0):
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).isoformat()


@pytest.fixture
def house(table):
    """`table` belongs to some DM; this adds the person who runs the place."""
    from app.database import SessionLocal
    from app.models import User
    t = table
    email = f"house{uuid.uuid4().hex[:8]}@x.io"
    tok = t.c.post("/auth/register", json={"email": email, "password": "password123", "display_name": "Host"}).json()["access_token"]
    me = t.c.get("/auth/me", headers=t.H).json()["id"]
    with SessionLocal() as db:
        db.query(User).filter(User.email == email).update({"is_admin": True})
        db.query(User).filter(User.id == me).update({"is_admin": False})
        db.commit()
    t.A, t.me = {"Authorization": f"Bearer {tok}"}, me
    assert t.c.patch("/house/settings", headers=t.A, json={"tavern": True, "places": ["Dragon", " Dragon ", "Bar"]}).json()["places"] == ["Dragon", "Bar"]
    yield t
    t.c.patch("/house/settings", headers=t.A, json={"tavern": False, "registration": "open", "board": True})


def enter(t):
    return t.c.get("/play/state", params=as_player(t)).status_code


def ask(t, **k):
    r = t.c.post(f"/campaigns/{t.cid}/table", headers=t.H, json={"kind": "open", "starts_at": when(), "people": 5, **k})
    assert r.status_code == 201, r.text
    return r.json()


def decide(t, b, **k):
    return t.c.patch(f"/house/tables/{b['id']}", headers=t.A, json=k)


def on_board(t):
    return [x["name"] for x in t.c.get("/tonight").json()["tables"] if x["token"] == t.share]


@needs_db
def test_nobody_sits_down_before_the_house_says_yes(house):
    from starlette.websockets import WebSocketDisconnect
    t = house
    assert enter(t) == 423
    with pytest.raises(WebSocketDisconnect) as e, t.c.websocket_connect(f"/ws/player?share_token={t.share}") as ws:
        ws.receive_json()
    assert e.value.code == 4423
    t.c.patch(f"/campaigns/{t.cid}", headers=t.H, json={"table_open": True})  # the home switch opens nothing here
    assert on_board(t) == [] and enter(t) == 423
    b = ask(t)
    assert b["status"] == "asked" and enter(t) == 423 and on_board(t) == []
    assert t.c.get("/house/waiting", headers=t.A).json()["tables"] >= 1
    assert decide(t, b, status="approved", place="Dragon").json()["place"] == "Dragon"
    assert enter(t) == 200 and on_board(t) == ["Cards"]
    with t.c.websocket_connect(f"/ws/player?share_token={t.share}") as ws:
        assert ws.receive_json()["type"] == "state"
        decide(t, b, status="closed")
        with pytest.raises(WebSocketDisconnect):
            for _ in range(5):
                ws.receive_json()
    assert enter(t) == 423 and on_board(t) == []


@needs_db
def test_a_private_party_plays_without_being_on_the_board(house):
    t = house
    b = ask(t, kind="party")
    decide(t, b, status="approved")
    assert enter(t) == 200 and on_board(t) == []


@needs_db
def test_a_table_ends_and_later_ones_let_players_choose_ahead(house):
    from app.database import SessionLocal
    from app.models import Booking
    t = house
    b = ask(t, starts_at=when(72))
    decide(t, b, status="approved")
    assert enter(t) == 200 and on_board(t) == ["Cards"]
    with SessionLocal() as db:
        db.query(Booking).filter(Booking.id == b["id"]).update({"starts_at": datetime.now(timezone.utc) - timedelta(hours=13)})
        db.commit()
    assert enter(t) == 423 and on_board(t) == []


@needs_db
def test_the_same_table_is_not_promised_twice(house):
    t = house
    a, b, c = ask(t, starts_at=when(30)), ask(t, starts_at=when(32)), ask(t, starts_at=when(34.5))
    assert decide(t, a, status="approved", place="Bar").status_code == 200
    r = decide(t, b, status="approved", place="bar")
    assert r.status_code == 409 and "taken" in r.json()["detail"]
    assert next(x for x in t.c.get("/house/tables", headers=t.A).json() if x["id"] == b["id"])["status"] == "asked"
    assert decide(t, c, status="approved", place="Bar").status_code == 200


@needs_db
def test_the_house_reserves_and_the_dm_says_for_what(house):
    t = house
    r = t.c.post("/house/tables", headers=t.A, json={"user_id": t.me, "kind": "party", "starts_at": when(), "place": "Dragon"})
    assert r.status_code == 201 and enter(t) == 423
    mine = t.c.get(f"/campaigns/{t.cid}/table", headers=t.H).json()
    assert [x["id"] for x in mine["reserved"]] == [r.json()["id"]] and not mine["open"]
    assert t.c.post(f"/campaigns/{t.cid}/table/{r.json()['id']}/use", headers=t.A).status_code == 404
    assert t.c.post(f"/campaigns/{t.cid}/table/{r.json()['id']}/use", headers=t.H).status_code == 200
    assert enter(t) == 200


@needs_db
def test_cancel_before_it_starts_not_after(house):
    t = house
    b = ask(t)
    decide(t, b, status="approved")
    assert t.c.delete(f"/campaigns/{t.cid}/table/{b['id']}", headers=t.H).status_code == 204
    assert enter(t) == 423 and decide(t, b, status="approved").status_code == 409
    b = ask(t, starts_at=when(-0.1))
    decide(t, b, status="approved")
    assert t.c.delete(f"/campaigns/{t.cid}/table/{b['id']}", headers=t.H).status_code == 409
    span = {"since": when(-24), "until": when(24)}
    assert b["id"] in [x["id"] for x in t.c.get("/house/history", headers=t.A, params=span).json()]
    # deleting the adventure keeps the record
    t.c.delete(f"/campaigns/{t.cid}", headers=t.H)
    row = next(x for x in t.c.get("/house/history", headers=t.A, params=span).json() if x["id"] == b["id"])
    assert row["title"] == "Cards" and row["dm"] == "DM"


@needs_db
def test_trust_pause_and_who_may_decide(house):
    t = house
    assert t.c.patch(f"/house/users/{t.me}", headers=t.H, json={"trusted": True}).status_code == 403
    assert t.c.get("/house/tables", headers=t.H).status_code == 403
    b = ask(t)
    assert decide(SimpleHost(t), b, status="approved").status_code == 403
    assert t.c.patch(f"/house/users/{t.me}", headers=t.A, json={"trusted": True}).status_code == 200
    assert ask(t)["status"] == "approved" and enter(t) == 200
    assert t.c.patch(f"/house/users/{t.me}", headers=t.A, json={"status": "paused"}).status_code == 200
    assert enter(t) == 423 and on_board(t) == []
    assert t.c.get("/campaigns", headers=t.H).status_code == 200            # they can still take their work home
    r = t.c.post(f"/campaigns/{t.cid}/table", headers=t.H, json={"kind": "open", "starts_at": when()})
    assert r.status_code == 403
    t.c.patch("/house/settings", headers=t.A, json={"tavern": False})
    assert enter(t) == 423                                                   # paused counts at home too
    t.c.patch(f"/house/users/{t.me}", headers=t.A, json={"status": "active"})
    assert enter(t) == 200


class SimpleHost:
    """The DM pretending to be the house."""
    def __init__(self, t):
        self.c, self.A = t.c, t.H


@needs_db
def test_a_new_dm_waits_for_the_house(house):
    t = house
    t.c.patch("/house/settings", headers=t.A, json={"registration": "ask"})
    new = {"email": f"new{uuid.uuid4().hex[:8]}@x.io", "password": "password123", "display_name": "Nia", "about": "Fridays"}
    r = t.c.post("/auth/register", json=new)
    assert r.status_code == 201 and r.json() is None
    login = {k: new[k] for k in ("email", "password")}
    assert t.c.post("/auth/login", json=login).status_code == 403
    assert t.c.post("/auth/login", json={**login, "password": "nope-nope"}).status_code == 401
    u = next(x for x in t.c.get("/house/users", headers=t.A).json() if x["email"] == new["email"])
    assert u["status"] == "pending" and u["about"] == "Fridays"
    t.c.patch(f"/house/users/{u['id']}", headers=t.A, json={"status": "active"})
    assert t.c.post("/auth/login", json=login).status_code == 200
