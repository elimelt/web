"""python -m pytest -q  (or run this file). Needs the two Mooncake traces."""
import json
import os

import numpy as np

import replay
from routing import BLOCK, ROOM, Server, choose


def plain(tr, price, limit=None):
    """The whole trace through routing.py."""
    servers = [Server() for _ in range(8)]
    out = []
    names, start = tr["blocks"].tolist(), tr["start"].tolist()
    for i, (tokens, now) in enumerate(zip(tr["inp"].astype(int).tolist(), tr["t"].tolist())):
        if i == limit:
            break
        prompt = names[start[i]:start[i + 1]]
        s = choose(servers, prompt[: (tokens - 1) // BLOCK], now, price)
        reused, done = s.read(prompt, tokens, now)
        out.append((servers.index(s), reused, done - now))
    return np.array(out)


def test_the_printed_rule_agrees_with_the_fast_replay():
    for name, price in (("mooncake-conversation", 0.3), ("mooncake-conversation", 0.0), ("mooncake-toolagent", 1.0)):
        tr = replay.trace(name)
        a = plain(tr, price)
        b = replay.run(tr, cap=ROOM, price=price)
        assert (a[:, 0] == b["where"]).all() and (a[:, 1] == b["hit"]).all()
        assert np.allclose(a[:, 2], b["wait"], atol=1e-6)


def test_home_is_the_first_blocks_and_nothing_else():
    tr = replay.trace("mooncake-conversation")
    where = replay.run(tr, rule=replay.HOME, depth=2)["where"]
    home = {}
    for i in range(len(where)):
        first = tuple(tr["blocks"][tr["start"][i]:tr["start"][i + 1]][:2])
        assert home.setdefault(first, where[i]) == where[i]


def test_reports():
    """Frequent reports are as good as none missing, and a router that never hears of any cache reuses by luck."""
    tr = replay.trace("mooncake-conversation")
    fresh = replay.run(tr, price=0.3)
    assert (replay.run(tr, price=0.3, cache_every=1e-6)["where"] == fresh["where"]).mean() > 0.99
    assert (replay.run(tr, price=0.3, queue_every=1e-6, add_own=True)["where"] == fresh["where"]).mean() > 0.99
    blind = replay.run(tr, price=0.3, cache_every=1e9)["reuse"]
    assert abs(blind - replay.run(tr, price=np.inf)["reuse"]) < 0.02


def test_no_rule_beats_one_cache_by_more_than_a_hair():
    for name in ("mooncake-conversation", "mooncake-toolagent"):
        tr = replay.trace(name)
        top = replay.pooled(tr)["reuse"]
        for rule in replay.RULES.values():
            assert replay.run(tr, **rule)["reuse"] < top + 0.001


def test_results_are_current():
    old = json.load(open(os.path.join(replay.HERE, "results.json")))
    for name, e in old.items():
        tr = replay.trace(name)
        for k, v in replay.RULES.items():
            r = replay.run(tr, **v)
            assert abs(r["reuse"] - e["rules"][k]["reuse"]) < 1e-4 and abs(r["mean"] - e["rules"][k]["mean_wait"]) < 1e-3


if __name__ == "__main__":
    for k, f in list(globals().items()):
        if k.startswith("test_"):
            f()
            print("ok", k)
