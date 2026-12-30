"""Looking after the server: space limits, files that really go, who stopped coming."""
from __future__ import annotations

import io
import json
import os
import zipfile
from datetime import datetime


from conftest import as_player, needs_db
from test_tavern import house  # noqa: F401  (a fixture)

KB = 1024


def pic(kb=100):
    return {"file": ("a.png", b"\x89PNG" + os.urandom(kb * KB), "image/png")}


def add_map(t, kb=100, name="Cave"):
    return t.c.post(f"/campaigns/{t.cid}/maps", headers=t.H, data={"name": name}, files=pic(kb))


def files(cid):
    from app.config import settings
    return [os.path.join(settings.media_dir, r, str(cid), f) for r in ("public", "protected")
            for f in (os.listdir(os.path.join(settings.media_dir, r, str(cid)))
                      if os.path.isdir(os.path.join(settings.media_dir, r, str(cid))) else [])]


def limit(t, mb):
    r = t.c.patch(f"/house/users/{t.me}", headers=t.A, json={"space_mb": mb})
    assert r.status_code == 200, r.text


def row(t):
    r = t.c.get("/house/space", headers=t.A)
    assert r.status_code == 200, r.text
    return next(d for d in r.json()["dms"] if d["id"] == t.me)


@needs_db
def test_deleting_and_replacing_give_the_space_back(table):
    t = table
    m = add_map(t).json()
    assert len(files(t.cid)) == 1
    t.c.delete(f"/maps/{m['id']}", headers=t.H)
    assert files(t.cid) == []
    g = t.c.post(f"/campaigns/{t.cid}/gallery", headers=t.H, data={"name": "x"}, files=pic()).json()
    t.c.delete(f"/campaigns/{t.cid}/gallery/{g['id']}", headers=t.H)
    assert files(t.cid) == []
    c = t.c.post(f"/campaigns/{t.cid}/creatures", headers=t.H, json={"name": "Rat"}).json()
    for kind in ("token", "hidden"):
        for _ in range(3):
            assert t.c.put(f"/creatures/{c['id']}/{kind}-image", headers=t.H, files=pic()).status_code == 200
    assert len(files(t.cid)) == 2
    t.c.delete(f"/creatures/{c['id']}", headers=t.H)
    assert files(t.cid) == []


@needs_db
def test_a_deleted_card_can_come_back_with_its_picture(table):
    t = table
    c = t.c.post(f"/campaigns/{t.cid}/cards", headers=t.H, json={"kind": "item", "title": "Sword"}).json()
    c = t.c.put(f"/campaigns/{t.cid}/cards/{c['id']}/image", headers=t.H, files=pic()).json()
    os.utime(files(t.cid)[0], (1, 1))  # uploaded long ago
    t.c.delete(f"/campaigns/{t.cid}/cards/{c['id']}", headers=t.H)
    from app import space
    from app.database import SessionLocal
    with SessionLocal() as db:
        space.sweep(db, t.cid)
        assert len(files(t.cid)) == 1
        os.utime(files(t.cid)[0], (1, 1))  # a day later
        space.sweep(db, t.cid)
        assert files(t.cid) == []


@needs_db
def test_the_limit_holds_for_every_way_in(house):  # noqa: F811
    t = house
    t.c.patch("/house/settings", headers=t.A, json={"tavern": False})
    limit(t, 1)
    first = add_map(t, 900).json()
    assert add_map(t, 200).status_code == 413
    assert t.c.post(f"/campaigns/{t.cid}/gallery", headers=t.H, data={"name": "x"}, files=pic(200)).status_code == 413
    card = t.c.post("/play/cards", params=as_player(t, "Pip"), json={"kind": "item", "title": "Mine"})
    r = t.c.put(f"/play/cards/{card.json()['id']}/image", params=as_player(t, "Pip"), files=pic(200))
    assert r.status_code == 413 and "Tell your DM" in r.json()["detail"]
    assert t.c.post("/library", headers=t.H, json={"campaign_id": t.cid}).status_code == 413
    assert t.c.post("/library/the-sunless-shrine/start", headers=t.H).status_code == 413
    assert len(files(t.cid)) == 1
    # What is there keeps working, small things still fit, and deleting makes room.
    assert t.c.get(first["image_path"]).status_code == 200
    assert add_map(t, 50).status_code == 201
    t.c.delete(f"/maps/{first['id']}", headers=t.H)
    assert add_map(t, 800).status_code == 201
    limit(t, 0)
    assert add_map(t, 2000).status_code == 201
    limit(t, None)
    assert row(t)["limit_mb"] == 2048 and row(t)["space_mb"] is None


@needs_db
def test_pictures_deleted_in_older_versions_dont_count_against_you(house):  # noqa: F811
    t = house
    limit(t, 1)
    add_map(t, 100)
    folder = os.path.dirname(files(t.cid)[0])
    ghost = os.path.join(folder, "0" * 32 + ".png")
    with open(ghost, "wb") as fh:
        fh.write(os.urandom(900 * KB))
    os.utime(ghost, (1, 1))
    left = t.c.get("/house/space", headers=t.A).json()["leftovers"]
    assert left["files"] >= 1 and left["bytes"] >= 900 * KB
    assert add_map(t, 500).status_code == 201 and not os.path.exists(ghost)


@needs_db
def test_cleaning_takes_only_what_nobody_uses(house):  # noqa: F811
    from app.config import settings
    t = house
    add_map(t)
    kept = files(t.cid)
    os.utime(kept[0], (1, 1))
    gone = os.path.join(settings.media_dir, "public", "11111111-1111-4111-8111-111111111111")
    other = os.path.join(settings.media_dir, "public", "not-ours")
    for d in (gone, other):
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "x.png"), "wb") as fh:
            fh.write(b"x" * 5000)
        os.utime(os.path.join(d, "x.png"), (1, 1))
    assert t.c.post("/house/space/clean", headers=t.A).json()["bytes"] >= 5000
    assert not os.listdir(gone) and os.listdir(other) and files(t.cid) == kept


@needs_db
def test_a_full_disk_stops_uploads_and_warns_the_house(house, monkeypatch):  # noqa: F811
    from app import space
    t = house
    monkeypatch.setattr(space, "disk", lambda: (100 * 1024**3, 1024**3 + 50 * KB))
    assert add_map(t, 100).status_code == 507 and add_map(t, 10).status_code == 201
    assert t.c.get("/house/waiting", headers=t.A).json()["space"] == 1
    assert t.c.get("/house/space", headers=t.A).json()["low"] is True


@needs_db
def test_visits_and_games_are_written_down(house):  # noqa: F811
    t = house
    t.c.patch("/house/settings", headers=t.A, json={"tavern": False})
    c = row(t)["campaigns"][0]
    assert row(t)["last_seen"] and c["last_opened"] is None and c["last_played"] is None
    tok = t.H["Authorization"].split()[1]
    with t.c.websocket_connect(f"/ws/player?share_token={t.share}"):
        pass
    assert row(t)["campaigns"][0]["last_played"] is None  # a player alone isn't a game
    with t.c.websocket_connect(f"/ws/dm?campaign_id={t.cid}&token={tok}") as dm:
        dm.receive_json()
        c = row(t)["campaigns"][0]
        assert c["last_opened"] and c["last_played"] is None and c["in_use"]
        assert t.c.delete(f"/house/campaigns/{t.cid}", headers=t.A).status_code == 409
        with t.c.websocket_connect(f"/ws/player?share_token={t.share}") as pl:
            pl.receive_json()
            assert datetime.fromisoformat(row(t)["campaigns"][0]["last_played"])


@needs_db
def test_the_house_keeps_a_copy_and_removes_a_campaign(house):  # noqa: F811
    t = house
    add_map(t)
    z = t.c.get(f"/house/campaigns/{t.cid}/export", headers=t.A)
    assert z.status_code == 200 and zipfile.ZipFile(io.BytesIO(z.content)).testzip() is None
    assert t.c.delete(f"/house/campaigns/{t.cid}", headers=t.A).status_code == 204
    assert files(t.cid) == [] and t.c.get(f"/campaigns/{t.cid}", headers=t.H).status_code == 404
    mine = t.c.get("/auth/space", headers=t.H).json()
    assert [n["removed"] for n in mine["notices"]] == ["Cards"]
    t.c.delete("/auth/notices", headers=t.H)
    assert t.c.get("/auth/space", headers=t.H).json()["notices"] == []
    back = t.c.post("/campaigns/import", headers=t.H, files={"file": ("c.zip", z.content, "application/zip")})
    assert back.status_code == 201 and len(files(back.json()["id"])) == 1


@needs_db
def test_only_the_house_looks_after_the_server(house):  # noqa: F811
    t = house
    for method, path in (("get", "/house/space"), ("post", "/house/space/clean"),
                         ("get", f"/house/campaigns/{t.cid}/export"), ("delete", f"/house/campaigns/{t.cid}")):
        assert getattr(t.c, method)(path, headers=t.H).status_code == 403, path
        assert getattr(t.c, method)(path).status_code == 401, path


@needs_db
def test_an_import_cant_multiply_one_picture_or_leave_half(table):
    from app.config import settings
    t = table

    def bundle(gallery):
        b = io.BytesIO()
        with zipfile.ZipFile(b, "w") as z:
            z.writestr("a.png", os.urandom(50 * KB))
            z.writestr("bundle.json", json.dumps({"format": "gametable-bundle", "version": 1, "campaign": {"name": "Many"},
                                                  "gallery": gallery}))
        return {"file": ("c.zip", b.getvalue(), "application/zip")}
    r = t.c.post("/campaigns/import", headers=t.H, files=bundle([{"name": "x", "image": "a.png"}] * 300))
    assert r.status_code == 201, r.text
    assert len(files(r.json()["id"])) == 1
    before = set(os.listdir(os.path.join(settings.media_dir, "public")))
    r = t.c.post("/campaigns/import", headers=t.H, files=bundle([{"image": "a.png"}, {"image": "missing.png"}]))
    assert r.status_code == 422 and set(os.listdir(os.path.join(settings.media_dir, "public"))) == before
