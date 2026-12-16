"""Fog geometry: covering an area again subtracts it from the revealed rects."""
from app import fog


def area(rects):
    return sum(r["w"] * r["h"] for r in rects)


def R(x, y, w, h):
    return {"type": "rect", "x": x, "y": y, "w": w, "h": h}


def test_cover_middle_leaves_a_frame():
    out = fog.cover([R(0, 0, 100, 100)], R(25, 25, 50, 50))
    assert area(out) == 100 * 100 - 50 * 50
    for r in out:  # nothing left inside the covered square
        assert r["x"] + r["w"] <= 25 or r["x"] >= 75 or r["y"] + r["h"] <= 25 or r["y"] >= 75


def test_cover_everything_and_nothing():
    assert fog.cover([R(10, 10, 20, 20)], R(0, 0, 100, 100)) == []
    assert fog.cover([R(10, 10, 20, 20)], R(50, 50, 10, 10)) == [R(10, 10, 20, 20)]


def test_cover_edge_overlap():
    out = fog.cover([R(0, 0, 100, 100)], R(50, -10, 100, 200))
    assert out == [R(0, 0, 50, 100)]


def test_clean_rect_normalises_and_rejects():
    assert fog.clean_rect({"type": "rect", "x": 10, "y": 10, "w": -5, "h": 4}) == R(5, 10, 5, 4)
    assert fog.clean_rect({"type": "rect", "x": 0, "y": 0, "w": 0.2, "h": 9}) is None
    assert fog.clean_rect({"type": "poly"}) is None
    assert fog.clean_rect({"x": "a", "y": 0, "w": 1, "h": 1}) is None
    assert fog.clean_list("nope") == []
