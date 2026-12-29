"""Screens, the house, tables tonight, the adventure shelf, and what the fog keeps secret."""
from __future__ import annotations

import io
import json
import uuid

import pytest

from conftest import as_player, needs_db

PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
       b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82")


def new_map(t, active=True, **grid):
    m = t.c.post(f"/campaigns/{t.cid}/maps", headers=t.H, data={"name": "Cellar", "width": 1000, "height": 800},
                 files={"file": ("m.png", io.BytesIO(PNG), "image/png")}).json()
    if active:
        t.c.patch(f"/campaigns/{t.cid}", headers=t.H, json={"active_map_id": m["id"]})
    if grid:
        t.c.patch(f"/maps/{m['id']}", headers=t.H, json=grid)
    return m


def token(t, m, **k):
    r = t.c.post(f"/maps/{m['id']}/tokens", headers=t.H, json={"label": "Goblin", "x": 500, "y": 500, **k})
    assert r.status_code == 201, r.text
    return r.json()


def reveal(t, m, x, y, w, h, op="reveal"):
    assert t.c.post(f"/maps/{m['id']}/fog", headers=t.H, json={"op": op, "shape": {"type": "rect", "x": x, "y": y, "w": w, "h": h}}).status_code == 200


def seen(t):
    return sorted(x["label"] for x in t.c.get("/play/state", params=as_player(t)).json()["tokens"])


def until(ws, kind):
    for _ in range(12):
        msg = ws.receive_json()
        if msg["type"] == kind:
            return msg
    raise AssertionError(f"no {kind}")


@needs_db
def test_what_waits_in_the_fog_never_leaves_the_server(table):
    t = table
    m = new_map(t)
    g = token(t, m)
    token(t, m, label="Pip", x=900, y=700, owner_seat_id=t.seats["Pip"])
    assert seen(t) == ["Pip"]                                       # the party is never lost in the dark
    with t.c.websocket_connect(f"/ws/player?share_token={t.share}") as p:
        first = p.receive_json()
        assert [x["label"] for x in first["tokens"]] == ["Pip"] and "Goblin" not in json.dumps(first)
        t.c.patch(f"/tokens/{g['id']}", headers=t.H, json={"x": 510})
        assert "Goblin" not in json.dumps(until(p, "tokens"))        # moving in the dark
        reveal(t, m, 450, 450, 120, 120)
        assert "Goblin" in json.dumps(until(p, "tokens"))            # the light finds it
        t.c.patch(f"/tokens/{g['id']}", headers=t.H, json={"x": 100, "y": 100})
        assert "Goblin" not in json.dumps(until(p, "tokens"))        # and it slips away
    t.c.patch(f"/tokens/{g['id']}", headers=t.H, json={"x": 500, "y": 500})
    assert seen(t) == ["Goblin", "Pip"]
    # the turn order keeps the same secret
    t.c.put(f"/campaigns/{t.cid}/combat", headers=t.H, json={"entries": [{"id": "g", "token_id": g["id"], "name": "Goblin", "init": 9}]})
    assert len(t.c.get("/play/combat", params=as_player(t)).json()["entries"]) == 1
    reveal(t, m, 0, 0, 1000, 800, op="hide")
    assert t.c.get("/play/combat", params=as_player(t)).json()["entries"] == []


@needs_db
def test_other_maps_stay_backstage(table):
    t = table
    new_map(t)
    other = new_map(t, active=False)
    with t.c.websocket_connect(f"/ws/player?share_token={t.share}") as p:
        until(p, "presence")
        token(t, other, label="Boss")
        reveal(t, other, 0, 0, 1000, 800)
        t.c.post(f"/campaigns/{t.cid}/roll", headers=t.H, json={"formula": "1d4", "visibility": "public"})
        msg = p.receive_json()
        assert msg["type"] == "dice_roll"                             # nothing about the boss came first


@needs_db
def test_grid_and_half_size_tokens(table):
    t = table
    m = new_map(t, grid_size=70.4, grid_offset_x=12.5)
    got = t.c.get(f"/maps/{m['id']}", headers=t.H).json()
    assert got["grid_size"] == 70.4 and got["grid_offset_x"] == 12.5
    tok = token(t, m)
    assert t.c.patch(f"/tokens/{tok['id']}", headers=t.H, json={"size": 1.5}).json()["size"] == 1.5
    for bad in ({"grid_size": 0}, {"grid_size": -4}, {"grid_color": "red; }"}, {"grid_type": "hexx"}):
        assert t.c.patch(f"/maps/{m['id']}", headers=t.H, json=bad).status_code == 422
    r = t.c.patch(f"/tokens/{tok['id']}", headers={**t.H, "Content-Type": "application/json"}, content='{"x": NaN}')
    assert r.status_code == 422


@needs_db
def test_a_tv_shows_the_table_and_only_what_players_see(table):
    t, c = table, table.c
    m = new_map(t)
    token(t, m, label="Lurker")
    tv = c.post("/screens").json()
    assert len(tv["code"]) == 4
    q = {"secret": tv["secret"]}
    assert c.get("/screens/state", params=q).json()["connected"] is False
    assert c.post(f"/campaigns/{t.cid}/screens", headers=t.H, json={"code": "AAAA"}).status_code == 404
    s = c.post(f"/campaigns/{t.cid}/screens", headers=t.H, json={"code": f" {tv['code'].lower()} ", "name": "By the bar"}).json()
    assert c.get("/screens/state", params=q).json()["connected"] is True
    with c.websocket_connect(f"/ws/screen?secret={tv['secret']}") as ws:
        first = ws.receive_json()
        assert first["type"] == "state" and "Lurker" not in json.dumps(first)
        assert first["table"]["link"] == t.share and first["screen"]["view"]["mode"] == "fit"
        assert c.get(f"/campaigns/{t.cid}/screens", headers=t.H).json()[0]["online"] is True
        # the DM aims it
        r = c.patch(f"/campaigns/{t.cid}/screens/{s['id']}", headers=t.H, json={"view": {"mode": "inch", "x": 5, "y": 6}, "settings": {"diagonal_in": 43}})
        assert r.json()["settings"]["diagonal_in"] == 43 and r.json()["settings"]["turns"] is True
        assert until(ws, "screen")["screen"]["view"]["mode"] == "inch"
        # it can say what it shows, and nothing else
        jwt = t.H["Authorization"].split()[1]
        with c.websocket_connect(f"/ws/dm?campaign_id={t.cid}&token={jwt}") as dm:
            assert all(v["name"] != "Screen" for v in until(dm, "presence")["viewers"])
            ws.send_json({"type": "ping", "x": 1, "y": 1})
            ws.send_json({"type": "screen_rect", "rect": {"x": 1, "y": 2, "w": 3, "h": 4}})
            msg = dm.receive_json()
            assert msg["type"] == "screen_rect" and msg["rect"]["w"] == 3
        # another DM can neither take it nor aim it
        other = {"Authorization": "Bearer " + c.post("/auth/register", json={
            "email": f"b{uuid.uuid4().hex[:8]}@x.io", "password": "password123", "display_name": "B"}).json()["access_token"]}
        oc = c.post("/campaigns", headers=other, json={"name": "Other"}).json()["id"]
        assert c.post(f"/campaigns/{oc}/screens", headers=other, json={"code": tv["code"]}).status_code == 409
        assert c.patch(f"/campaigns/{oc}/screens/{s['id']}", headers=other, json={"name": "x"}).status_code == 404
        assert c.patch(f"/campaigns/{t.cid}/screens/{s['id']}", headers=other, json={"name": "x"}).status_code == 404
        # taken off
        assert c.delete(f"/campaigns/{t.cid}/screens/{s['id']}", headers=t.H).status_code == 204
        assert until(ws, "screen_off")
    st = c.get("/screens/state", params=q).json()
    assert st["connected"] is False and st["code"] != tv["code"]
    own = c.post(f"/campaigns/{t.cid}/screens", headers=t.H, json={}).json()
    assert own["secret"] and c.get("/screens/state", params={"secret": own["secret"]}).json()["connected"] is True


@needs_db
def test_a_new_table_link_puts_out_whoever_had_the_old_one(table):
    t, c = table, table.c
    with c.websocket_connect(f"/ws/player?share_token={t.share}") as p:
        until(p, "presence")
        link = c.get(f"/campaigns/{t.cid}/share-links", headers=t.H).json()[0]
        c.delete(f"/campaigns/{t.cid}/share-links/{link['id']}", headers=t.H)
        with pytest.raises(Exception):
            for _ in range(5):
                p.receive_json()


@needs_db
def test_tables_tonight(table):
    t, c = table, table.c
    assert all(x["token"] != t.share for x in c.get("/tonight").json()["tables"])       # closed until the DM opens it
    c.patch(f"/campaigns/{t.cid}", headers=t.H, json={"table_open": True, "table_info": {"blurb": "Rats!", "when": "19:30"}})
    mine = next(x for x in c.get("/tonight").json()["tables"] if x["token"] == t.share)
    assert mine["blurb"] == "Rats!" and mine["seats"] == 2 and mine["free"] == 0
    c.post(f"/campaigns/{t.cid}/seats/{t.seats['Pip']}/reset", headers=t.H)
    assert next(x for x in c.get("/tonight").json()["tables"] if x["token"] == t.share)["free"] == 1


@pytest.fixture
def boss(table):
    """The person who runs the house (in tests: whoever we say)."""
    from app.database import SessionLocal
    from app.models import User
    uid = table.c.get("/auth/me", headers=table.H).json()["id"]
    with SessionLocal() as db:
        db.get(User, uuid.UUID(uid)).is_admin = True
        db.commit()
    yield table
    table.c.patch("/house/settings", headers=table.H, json={"registration": "open", "board": True, "name": ""})


@needs_db
def test_who_can_open_an_account(boss):
    from app.routers import auth
    t, c = boss, boss.c
    who = lambda **k: {"email": f"n{uuid.uuid4().hex[:8]}@x.io", "password": "password123", "display_name": "N", **k}
    h = c.patch("/house/settings", headers=t.H, json={"registration": "code", "name": "The Prancing Goat"}).json()
    assert c.get("/house").json()["name"] == "The Prancing Goat" and h["code"] not in c.get("/house").text
    assert c.post("/auth/register", json=who()).status_code == 403
    r = c.post("/auth/register", json=who(code=h["code"].lower()))
    assert r.status_code == 201 and r.json()["user"]["is_admin"] is False
    plain = {"Authorization": "Bearer " + r.json()["access_token"]}
    for path in ("/house/settings", "/house/users"):
        assert c.get(path, headers=plain).status_code == 403 and c.get(path).status_code == 401
    auth._failures.clear()
    codes = [c.post("/auth/register", json=who(code="WRONG")).status_code for _ in range(8)]
    assert codes[:6] == [403] * 6 and codes[7] == 429
    auth._failures.clear()
    c.patch("/house/settings", headers=t.H, json={"registration": "closed"})
    assert c.post("/auth/register", json=who(code=h["code"])).status_code == 403


@needs_db
def test_accounts_and_passwords(boss):
    from app.routers import auth
    t, c = boss, boss.c
    email = f"dm{uuid.uuid4().hex[:8]}@x.io"
    made = c.post("/house/users", headers=t.H, json={"email": email, "display_name": "Lía"}).json()
    sign_in = lambda pw: c.post("/auth/login", json={"email": email, "password": pw})
    old = {"Authorization": "Bearer " + sign_in(made["password"]).json()["access_token"]}
    cid = c.post("/campaigns", headers=old, json={"name": "Lía's"}).json()["id"]
    import time
    time.sleep(1.1)                                                        # sign-ins are dated to the second
    assert c.post("/auth/password", headers=old, json={"current": "nope", "new": "another-one"}).status_code == 403
    new = c.post("/auth/password", headers=old, json={"current": made["password"], "new": "another-one"}).json()["access_token"]
    assert c.get("/auth/me", headers=old).status_code == 401               # the old sign-in is dead everywhere
    assert c.get("/auth/me", headers={"Authorization": f"Bearer {new}"}).status_code == 200
    again = c.post(f"/house/users/{made['id']}/password", headers=t.H).json()["password"]
    assert sign_in("another-one").status_code == 401 and sign_in(again).status_code == 200
    codes = [sign_in("bad").status_code for _ in range(8)]
    assert codes[:6] == [401] * 6 and codes[7] == 429
    auth._failures.clear()
    me = c.get("/auth/me", headers=t.H).json()["id"]
    assert c.delete(f"/house/users/{me}", headers=t.H).status_code == 409
    assert c.delete(f"/house/users/{made['id']}", headers=t.H).status_code == 204
    assert c.get(f"/campaigns/{cid}", headers=t.H).status_code == 404 and sign_in(again).status_code == 401


@needs_db
def test_the_adventure_shelf(table):
    t, c = table, table.c
    shelf = c.get("/library", headers=t.H).json()
    shrine = next(x for x in shelf if x["id"] == "the-sunless-shrine")
    assert shrine["built_in"] and shrine["heroes"] == 4 and c.get("/library").status_code == 401
    a, b = (c.post("/library/the-sunless-shrine/start", headers=t.H).json() for _ in range(2))
    assert a["id"] != b["id"] and a["active_map_id"] and a["table_open"] is False
    item = c.post("/library", headers=t.H, json={"campaign_id": a["id"]}).json()["id"]
    other = {"Authorization": "Bearer " + c.post("/auth/register", json={
        "email": f"b{uuid.uuid4().hex[:8]}@x.io", "password": "password123", "display_name": "B"}).json()["access_token"]}
    assert any(x["id"] == item and x["by"] == "DM" and not x["mine"] for x in c.get("/library", headers=other).json())
    assert c.post(f"/library/{item}/start", headers=other).status_code == 201
    assert c.delete(f"/library/{item}", headers=other).status_code == 403
    assert c.post("/library", headers=other, json={"campaign_id": a["id"]}).status_code == 404
    assert c.delete(f"/library/{item}", headers=t.H).status_code == 204
    assert c.post("/library/..%2f..%2fetc/start", headers=t.H).status_code == 404


def test_the_example_secret_is_never_used(tmp_path, monkeypatch):
    from app.config import get_settings
    monkeypatch.setenv("MEDIA_DIR", str(tmp_path))
    monkeypatch.setenv("JWT_SECRET", "change-me-generate-a-long-random-string")
    get_settings.cache_clear()
    first = get_settings().jwt_secret
    get_settings.cache_clear()
    assert len(first) >= 32 and not first.startswith("change-me") and get_settings().jwt_secret == first
    get_settings.cache_clear()
