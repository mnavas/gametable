"""Combat, token status and pings: what players may know, and what they may change.

Needs a migrated PostgreSQL (GAMETABLE_TEST_DB=1), like test_cards.py.
"""
from __future__ import annotations

import base64
import json

from conftest import as_player, needs_db

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")


def board(t):
    """A map with Pip's token, a goblin, and a hidden ogre."""
    c = t.c
    m = c.post(f"/campaigns/{t.cid}/maps", headers=t.H, data={"name": "Cave", "width": 700, "height": 700},
               files={"file": ("m.png", PNG, "image/png")}).json()
    c.patch(f"/campaigns/{t.cid}", headers=t.H, json={"active_map_id": m["id"]})
    c.post(f"/maps/{m['id']}/fog", headers=t.H, json={"op": "reveal", "shape": {"type": "rect", "x": 0, "y": 0, "w": 700, "h": 700}})
    tok = lambda **kw: c.post(f"/maps/{m['id']}/tokens", headers=t.H, json=kw).json()
    pip = tok(label="Pip", owner_seat_id=t.seats["Pip"], hp=12, hp_max=12)
    gob = tok(label="Goblin", hp=7, hp_max=7, conditions=["Prone"])
    ogre = tok(label="Ogre", hidden_from_players=True, hp=59, hp_max=59)
    return m, pip, gob, ogre


def start(t, pip, gob, ogre, turn=0):
    return t.c.put(f"/campaigns/{t.cid}/combat", headers=t.H, json={"round": 1, "turn": turn, "entries": [
        {"id": "o", "token_id": ogre["id"], "name": "Ogre", "init": 18},
        {"id": "g", "token_id": gob["id"], "name": "Goblin", "init": 12},
        {"id": "p", "token_id": pip["id"], "name": "Pip", "init": None},
        {"id": "l", "name": "Lair action", "init": 20, "hidden": True},
    ]}).json()


@needs_db
def test_monster_hp_stays_with_the_dm(table):
    t, c = table, table.c
    m, pip, gob, ogre = board(t)
    seen = {x["label"]: x for x in c.get("/play/state", params=as_player(t, "Orin")).json()["tokens"]}
    assert "Ogre" not in seen
    assert seen["Goblin"]["hp"] is None and seen["Goblin"]["conditions"] == ["Prone"]   # conditions: yes; hp: no
    assert seen["Pip"]["hp"] == 12 and seen["Pip"]["hp_max"] == 12                       # the party's: yes


@needs_db
def test_players_change_only_their_own_status(table):
    t, c = table, table.c
    m, pip, gob, ogre = board(t)
    r = c.post(f"/play/tokens/{pip['id']}/status", params=as_player(t, "Pip"), json={"hp": 5, "conditions": ["Poisoned"]})
    assert r.status_code == 200 and r.json()["hp"] == 5 and r.json()["conditions"] == ["Poisoned"]
    assert c.post(f"/play/tokens/{pip['id']}/status", params=as_player(t, "Orin"), json={"hp": 0}).status_code == 403
    assert c.post(f"/play/tokens/{gob['id']}/status", params=as_player(t, "Pip"), json={"hp": 0}).status_code == 403
    assert c.post(f"/play/tokens/{ogre['id']}/status", params=as_player(t, "Pip"), json={"hp": 0}).status_code == 404
    assert c.post(f"/play/tokens/{pip['id']}/status", params=as_player(t, "Pip"), json={"conditions": ["x" * 31]}).status_code == 422


@needs_db
def test_players_see_the_order_without_hidden_entries(table):
    t, c = table, table.c
    m, pip, gob, ogre = board(t)
    dm = start(t, pip, gob, ogre, turn=0)
    assert [e["name"] for e in dm["entries"]] == ["Ogre", "Goblin", "Pip", "Lair action"]
    pub = c.get("/play/combat", params=as_player(t)).json()
    assert [e["name"] for e in pub["entries"]] == ["Goblin", "Pip"]
    assert pub["current_id"] is None and pub["hidden_turn"] is True          # the ogre acts: players only learn "the DM"
    assert "Ogre" not in json.dumps(pub) and "Lair" not in json.dumps(pub)
    c.put(f"/campaigns/{t.cid}/combat", headers=t.H, json={**dm, "turn": 1})
    pub = c.get("/play/combat", params=as_player(t)).json()
    assert pub["current_id"] == "g" and pub["hidden_turn"] is False
    # revealing the ogre puts it in the players' order
    c.patch(f"/tokens/{ogre['id']}", headers=t.H, json={"hidden_from_players": False})
    assert [e["name"] for e in c.get("/play/combat", params=as_player(t)).json()["entries"]] == ["Ogre", "Goblin", "Pip"]


@needs_db
def test_player_rolls_initiative_and_the_turn_stays_put(table):
    t, c = table, table.c
    m, pip, gob, ogre = board(t)
    start(t, pip, gob, ogre, turn=1)                                          # the goblin's turn
    assert c.post("/play/combat/initiative", params=as_player(t, "Orin"), json={"bonus": 2}).status_code == 409
    r = c.post("/play/combat/initiative", params=as_player(t, "Pip"), json={"bonus": 3})
    assert r.status_code == 200 and 4 <= r.json()["total"] <= 23
    dm = c.get(f"/campaigns/{t.cid}/combat", headers=t.H).json()
    order = [e["name"] for e in dm["entries"]]
    assert dm["entries"][dm["turn"]]["name"] == "Goblin"                     # still the goblin's turn
    inits = [e["init"] for e in dm["entries"]]
    assert None not in inits and inits == sorted(inits, reverse=True) and "Pip" in order
    rolls = c.get("/play/dice", params=as_player(t)).json()
    assert rolls[0]["detail"]["label"] == "Initiative"
    # the fight ends
    assert c.delete(f"/campaigns/{t.cid}/combat", headers=t.H).status_code == 204
    assert c.get("/play/combat", params=as_player(t)).json() is None


@needs_db
def test_pings_carry_who_and_only_the_dm_leads(table):
    t, c = table, table.c
    with c.websocket_connect(f"/ws/player?share_token={t.share}&claim_token={t.claims['Pip']}") as pip:
        assert pip.receive_json()["type"] == "state"
        while pip.receive_json()["type"] != "presence":
            pass
        pip.send_json({"type": "ping", "x": 10, "y": 20, "lead": True})
        msg = pip.receive_json()
        assert msg["type"] == "ping" and msg["name"] == "Pip" and msg["lead"] is False and msg["is_dm"] is False
        pip.send_json({"type": "ping", "x": "nope", "y": 1})                    # ignored
        jwt = t.H["Authorization"].split()[1]
        with c.websocket_connect(f"/ws/dm?campaign_id={t.cid}&token={jwt}") as dm:
            assert dm.receive_json()["type"] == "state"
            dm.send_json({"type": "ping", "x": 1, "y": 2, "lead": True})
            while (msg := pip.receive_json())["type"] != "ping":
                pass
            assert msg["lead"] is True and msg["is_dm"] is True


@needs_db
def test_health_and_conditions_travel_in_bundles_but_the_fight_does_not(table):
    t, c = table, table.c
    m, pip, gob, ogre = board(t)
    start(t, pip, gob, ogre)
    data = c.get(f"/campaigns/{t.cid}/export", headers=t.H).content
    new = c.post("/campaigns/import", headers=t.H, files={"file": ("c.zip", data, "application/zip")}).json()
    assert c.get(f"/campaigns/{new['id']}/combat", headers=t.H).json() is None
    nm = c.get(f"/campaigns/{new['id']}/maps", headers=t.H).json()[0]
    got = {x["label"]: x for x in c.get(f"/maps/{nm['id']}/tokens", headers=t.H).json()}
    assert (got["Goblin"]["hp"], got["Goblin"]["hp_max"], got["Goblin"]["conditions"]) == (7, 7, ["Prone"])
    assert got["Ogre"]["hp"] == 59
