"""Dice formulas: single and multi-group, modifiers, limits."""
import pytest
from app.security import DiceError, roll_formula


def test_classic():
    d = roll_formula("1d20+5")
    assert d["groups"] == [{"count": 1, "sides": 20, "sign": 1, "rolls": d["rolls"]}]
    assert d["modifier"] == 5 and d["total"] == d["rolls"][0] + 5


def test_multi_group_and_negative():
    for _ in range(200):
        d = roll_formula("2d20 + 1d6 - 1d4 + 3 - 1")
        g = d["groups"]
        assert [(x["count"], x["sides"], x["sign"]) for x in g] == [(2, 20, 1), (1, 6, 1), (1, 4, -1)]
        assert d["modifier"] == 2
        assert d["total"] == sum(g[0]["rolls"]) + sum(g[1]["rolls"]) - sum(g[2]["rolls"]) + 2
        assert all(1 <= r <= 20 for r in g[0]["rolls"])


def test_shorthands():
    assert roll_formula("d8")["groups"][0]["count"] == 1
    assert roll_formula("d%")["groups"][0]["sides"] == 100


@pytest.mark.parametrize("bad", ["", "5", "2x6", "1d20++3", "1d20 3", "d1", "101d6", "60d6+60d6", "1d20+abc"])
def test_rejects(bad):
    with pytest.raises(DiceError):
        roll_formula(bad)
