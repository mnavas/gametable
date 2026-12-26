"""Cards: who sees what, who may move what, and secrets that stay with the DM.

The API tests need a migrated PostgreSQL. Point GAMETABLE_TEST_DB at one, e.g.
  docker run -d -p 5434:5432 -e POSTGRES_USER=gt -e POSTGRES_PASSWORD=gt -e POSTGRES_DB=gt postgres:16
  DATABASE_URL=postgresql+psycopg://gt:gt@localhost:5434/gt alembic upgrade head
  GAMETABLE_TEST_DB=1 DATABASE_URL=... pytest tests/test_cards.py
Without it only the pure checks run.
"""
from __future__ import annotations

import json
import os
import uuid
from types import SimpleNamespace

import pytest

from app.routers.cards import visible_to
from app.schemas import CardPublic


def test_visibility_rules():
    me, other = uuid.uuid4(), uuid.uuid4()
    assert not visible_to("dm", None, me)
    assert visible_to("party", None, me) and visible_to("party", None, None)
    assert visible_to("seat", me, me)
    assert not visible_to("seat", other, me) and not visible_to("seat", me, None)


def test_public_card_drops_secret_rows_and_dm_notes():
    card = SimpleNamespace(
        id=uuid.uuid4(), kind="item", title="Ruby ring", tagline="Ring", body="Warm to the touch.",
        fields=[{"label": "Weight", "value": "-", "secret": False},
                {"label": "Sells for", "value": "250 gp", "secret": True}],
        dm_notes="Cursed: -2 to saves", image_path=None, location="party", holder_seat_id=None,
        created_by_seat_id=None, updated_at="2026-12-25T00:00:00Z")
    out = json.dumps(CardPublic.from_card(card).model_dump(mode="json"))
    assert "Weight" in out
    assert "250 gp" not in out and "Sells for" not in out and "Cursed" not in out and "dm_notes" not in out


needs_db = pytest.mark.skipif(not os.environ.get("GAMETABLE_TEST_DB"), reason="needs a migrated PostgreSQL")


@pytest.fixture
def table():
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    tok = c.post("/auth/register", json={"email": f"dm{uuid.uuid4().hex[:8]}@x.io", "password": "password123",
                                          "display_name": "DM"}).json()["access_token"]
    H = {"Authorization": f"Bearer {tok}"}
    cid = c.post("/campaigns", json={"name": "Cards"}, headers=H).json()["id"]
    share = c.post(f"/campaigns/{cid}/share-links", json={}, headers=H).json()["token"]
    seats = {n: c.post(f"/campaigns/{cid}/seats", json={"name": n}, headers=H).json()["id"] for n in ("Pip", "Orin")}
    claims = {n: c.post(f"/play/seats/{sid}/claim", params={"share_token": share},
                        json={"player_name": n}).json()["claim_token"] for n, sid in seats.items()}
    return SimpleNamespace(c=c, H=H, cid=cid, share=share, seats=seats, claims=claims)


def as_player(t, who=None):
    p = {"share_token": t.share}
    if who:
        p["claim_token"] = t.claims[who]
    return p


@needs_db
def test_dm_card_travels_and_keeps_its_secrets(table):
    t, c = table, table.c
    card = c.post(f"/campaigns/{t.cid}/cards", headers=t.H, json={
        "kind": "item", "title": "Ruby ring", "body": "Warm.",
        "fields": [{"label": "Sells for", "value": "250 gp", "secret": True}, {"label": "", "value": ""}],
        "dm_notes": "Cursed"}).json()
    assert card["location"] == "dm" and len(card["fields"]) == 1        # empty rows dropped
    # in the DM's deck: no player sees it, not even by id
    assert c.get("/play/cards", params=as_player(t, "Pip")).json() == []
    assert c.post(f"/play/cards/{card['id']}/move", params=as_player(t, "Pip"), json={"to": "me"}).status_code == 404
    # on the party table: everyone sees it, nobody sees the secret
    c.post(f"/campaigns/{t.cid}/cards/{card['id']}/move", headers=t.H, json={"location": "party"})
    seen = c.get("/play/cards", params=as_player(t)).text
    assert "Ruby ring" in seen and "250 gp" not in seen and "Cursed" not in seen
    # Pip takes it: Orin no longer sees it
    r = c.post(f"/play/cards/{card['id']}/move", params=as_player(t, "Pip"), json={"to": "me"})
    assert r.status_code == 200 and r.json()["holder_seat_id"] == t.seats["Pip"]
    assert c.get("/play/cards", params=as_player(t, "Orin")).json() == []
    # Orin can't take it or move it now
    assert c.post(f"/play/cards/{card['id']}/move", params=as_player(t, "Orin"), json={"to": "me"}).status_code == 404
    # Pip gives it to Orin
    c.post(f"/play/cards/{card['id']}/move", params=as_player(t, "Pip"), json={"to": "seat", "seat_id": t.seats["Orin"]})
    assert [x["title"] for x in c.get("/play/cards", params=as_player(t, "Orin")).json()] == ["Ruby ring"]
    # a player may not edit or delete the DM's card, only hand it back
    assert c.patch(f"/play/cards/{card['id']}", params=as_player(t, "Orin"), json={"title": "x"}).status_code == 403
    assert c.delete(f"/play/cards/{card['id']}", params=as_player(t, "Orin")).status_code == 403
    c.post(f"/play/cards/{card['id']}/move", params=as_player(t, "Orin"), json={"to": "dm"})
    assert c.get("/play/cards", params=as_player(t, "Orin")).json() == []
    # the DM still sees everything
    dm = c.get(f"/campaigns/{t.cid}/cards", headers=t.H).json()
    assert dm[0]["dm_notes"] == "Cursed" and dm[0]["fields"][0]["secret"] is True


@needs_db
def test_player_cards(table):
    t, c = table, table.c
    # watching without a character: can't make cards
    assert c.post("/play/cards", params=as_player(t), json={"title": "Shield"}).status_code == 403
    spell = c.post("/play/cards", params=as_player(t, "Pip"), json={
        "title": "Magic missile", "tagline": "1st-level evocation",
        "fields": [{"label": "Damage", "value": "3×(1d4+1)", "secret": True}]}).json()
    assert spell["kind"] == "spell" and spell["holder_seat_id"] == t.seats["Pip"]
    assert spell["fields"][0]["secret"] is False                       # nothing hidden from its own player
    assert c.get("/play/cards", params=as_player(t, "Orin")).json() == []
    c.post(f"/play/cards/{spell['id']}/move", params=as_player(t, "Pip"), json={"to": "party"})
    assert len(c.get("/play/cards", params=as_player(t, "Orin")).json()) == 1
    # Orin didn't make it: can't edit it
    assert c.patch(f"/play/cards/{spell['id']}", params=as_player(t, "Orin"), json={"title": "x"}).status_code == 403
    assert c.patch(f"/play/cards/{spell['id']}", params=as_player(t, "Pip"), json={"title": "Magic Missile"}).json()["title"] == "Magic Missile"
    assert c.delete(f"/play/cards/{spell['id']}", params=as_player(t, "Pip")).status_code == 204
    assert c.get(f"/campaigns/{t.cid}/cards", headers=t.H).json() == []


@needs_db
def test_deleting_a_character_puts_their_cards_on_the_table(table):
    t, c = table, table.c
    card = c.post(f"/campaigns/{t.cid}/cards", headers=t.H, json={
        "title": "Map fragment", "kind": "clue", "location": "seat", "holder_seat_id": t.seats["Pip"]}).json()
    assert c.post(f"/campaigns/{t.cid}/cards", headers=t.H, json={
        "title": "x", "location": "seat"}).status_code == 422          # a pack needs a character
    c.delete(f"/campaigns/{t.cid}/seats/{t.seats['Pip']}", headers=t.H)
    after = [x for x in c.get(f"/campaigns/{t.cid}/cards", headers=t.H).json() if x["id"] == card["id"]][0]
    assert after["location"] == "party" and after["holder_seat_id"] is None


@needs_db
def test_live_updates_are_filtered_per_player(table):
    t, c = table, table.c
    with c.websocket_connect(f"/ws/player?share_token={t.share}&claim_token={t.claims['Orin']}") as orin:
        snap = orin.receive_json()
        assert snap["type"] == "state" and snap["cards"] == []
        while orin.receive_json()["type"] != "presence":
            pass
        card = c.post(f"/campaigns/{t.cid}/cards", headers=t.H, json={
            "title": "Potion", "fields": [{"label": "Price", "value": "50 gp", "secret": True}]}).json()
        msg = orin.receive_json()          # a card in the DM's deck: Orin gets the (empty) list, no event
        assert msg == {"type": "cards", "cards": []}
        c.post(f"/campaigns/{t.cid}/cards/{card['id']}/move", headers=t.H,
               json={"location": "seat", "holder_seat_id": t.seats["Orin"]})
        msg = orin.receive_json()
        assert msg["event"]["action"] == "move" and msg["event"]["to"]["seat_id"] == t.seats["Orin"]
        assert msg["cards"][0]["title"] == "Potion" and "50 gp" not in json.dumps(msg)


@needs_db
def test_cards_travel_in_a_campaign_bundle(table):
    t, c = table, table.c
    c.post(f"/campaigns/{t.cid}/cards", headers=t.H, json={
        "title": "Ruby ring", "fields": [{"label": "Sells for", "value": "250 gp", "secret": True}],
        "dm_notes": "Cursed", "location": "seat", "holder_seat_id": t.seats["Pip"]})
    c.post(f"/campaigns/{t.cid}/cards", headers=t.H, json={"title": "Find the shrine", "kind": "quest",
                                                           "location": "party"})
    data = c.get(f"/campaigns/{t.cid}/export", headers=t.H).content
    new = c.post("/campaigns/import", headers=t.H, files={"file": ("c.zip", data, "application/zip")}).json()
    cards = {x["title"]: x for x in c.get(f"/campaigns/{new['id']}/cards", headers=t.H).json()}
    seats = {s["id"]: s["name"] for s in c.get(f"/campaigns/{new['id']}/seats", headers=t.H).json()}
    ring = cards["Ruby ring"]
    assert ring["location"] == "seat" and seats[ring["holder_seat_id"]] == "Pip"
    assert ring["dm_notes"] == "Cursed" and ring["fields"][0] == {"label": "Sells for", "value": "250 gp", "secret": True}
    assert cards["Find the shrine"]["location"] == "party" and cards["Find the shrine"]["kind"] == "quest"
