"""Shared test pieces. The API tests need a migrated PostgreSQL: see test_cards.py."""
from __future__ import annotations

import os
import tempfile
import uuid
from types import SimpleNamespace

import pytest

# Pictures and secrets go to a folder of their own, never to a real install's.
os.environ["MEDIA_DIR"] = tempfile.mkdtemp(prefix="gametable-test-")
os.environ["ALLOW_REGISTRATION"] = "open"
os.environ["LIBRARY_DIR"] = os.path.join(os.path.dirname(__file__), "..", "..", "content", "adventures")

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


