"""Checks facts.py and counts.py. Run: python3 test_facts.py

Text is compared with what Automerge 3.5.0 returned for 80 recorded sessions
(reference-sessions.json, written by reference.mjs). Everything is then
delivered in random order, grouped at random and more than once.
"""
import json
import pathlib
import random

import counts
import facts as f

HERE = pathlib.Path(__file__).parent
WHO = {"o": "o", "A": "A", "B": "B"}


def replay(session):
    base = frozenset()
    for i, ch in enumerate(session["base"]):
        left = f.characters(base)[i - 1][0] if i else None
        base = f.type_after(base, "o", left, ch)
    state = {"A": base, "B": base}
    for a in session["actions"]:
        if "sync" in a:
            state["A"] = state["B"] = f.merge(state["A"], state["B"])
            continue
        r, s = a["r"], state[a["r"]]
        shown = f.characters(s)
        if "del" in a:
            state[r] = f.delete(s, r, shown[a["del"]][0])
        else:
            left = shown[a["ins"] - 1][0] if a["ins"] else None
            state[r] = f.type_after(s, r, left, a["ch"])
    assert state["A"] == state["B"]
    return state["A"]


def shuffled_delivery(facts, rng):
    """The same facts, cut into random messages, some sent twice."""
    parts = [frozenset(rng.sample(sorted(facts, key=repr), rng.randint(1, len(facts)))) for _ in range(6)]
    parts += [frozenset({x}) for x in facts]
    parts += parts[:3]
    rng.shuffle(parts)
    got = frozenset()
    for p in parts:
        got = f.merge(got, p)
        f.text(got)  # must not fail while a neighbour is still missing
    return got


def test_text():
    rng = random.Random(1)
    sessions = json.loads((HERE / "reference-sessions.json").read_text())["sessions"]
    for s in sessions:
        state = replay(s)
        assert f.text(state) == s["automerge"], s["seed"]
        assert f.text(shuffled_delivery(state, rng)) == s["automerge"]
    return len(sessions)


def test_set(runs=2000):
    """Against the definition: on the list if some add is in no remove's past."""
    rng = random.Random(2)
    for _ in range(runs):
        state = [frozenset(), frozenset(), frozenset()]
        past = [frozenset(), frozenset(), frozenset()]
        events = {}
        for e in range(rng.randint(1, 14)):
            r = rng.randrange(3)
            step = rng.random()
            if step < 0.4:
                o = rng.randrange(3)
                state[r], past[r] = f.merge(state[r], state[o]), past[r] | past[o]
                continue
            kind, item = ("add" if step < 0.75 else "remove"), rng.choice("xy")
            state[r] = getattr(f, kind)(state[r], f"r{r}", item)
            events[e] = (kind, item, past[r])
            past[r] = past[r] | {e}
        for r in range(3):
            want = {events[e][1] for e in past[r] if events[e][0] == "add" and not any(
                events[d][0] == "remove" and events[d][1] == events[e][1] and e in events[d][2] for d in past[r])}
            assert {i for _, i in f.standing(state[r])} == want
    return runs


def test_counts(runs=2000):
    """max per phone gives the size of the union of the birds heard about."""
    rng = random.Random(3)
    for _ in range(runs):
        c, seen, old = [{}, {}, {}], [set(), set(), set()], []
        for k in range(30):
            r = rng.randrange(3)
            if rng.random() < 0.5:
                c[r] = counts.saw_one(c[r], r)
                seen[r] = seen[r] | {k}
            old.append((c[r], seen[r]))
            r, (msg, birds) = rng.randrange(3), rng.choice(old)  # late, repeated or lost
            c[r], seen[r] = counts.merge(c[r], msg), seen[r] | birds
            assert counts.total(c[r]) == len(seen[r])
    return runs


if __name__ == "__main__":
    print(f"text: {test_text()} sessions as Automerge has them, then redelivered in random order")
    print(f"set: {test_set()} random runs match the definition")
    print(f"counter: {test_counts()} random runs count each bird once")
