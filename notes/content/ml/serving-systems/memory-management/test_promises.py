"""python3 content/ml/serving-systems/memory-management/test_promises.py (from notes/, about 20 s)

Checks promises.py against a slow version written another way, and blocks.py,
the listing in the note, against kvsim.py.
"""

import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import blocks  # noqa: E402
from kvsim import simulate  # noqa: E402
from measure_promises import BUDGET, block_server  # noqa: E402
from promises import simulate_promise  # noqa: E402

SLICE = json.loads((HERE / "slices.json").read_text())["conv"]


def slow(reqs, budget, extra, max_len=8192):
    """The same rules with memory as a list that names the owner of every slot."""
    memory = [None] * budget
    text = {i: c for i, (c, _) in enumerate(reqs)}
    goal = {i: c + g for i, (c, g) in enumerate(reqs)}
    queue, inside, counts, back, again = list(text), [], [], 0, 0

    def leave(i):
        inside.remove(i)
        for k, owner in enumerate(memory):
            if owner == i:
                memory[k] = None

    while queue or inside:
        returned = [i for i in inside if memory.count(i) == text[i]]
        for i in returned:
            leave(i)
            back += 1
            again += text[i]
        for i in list(inside):
            text[i] += 1
            if text[i] == goal[i]:
                leave(i)
        queue = returned + queue
        while queue:
            i = queue[0]
            want = goal[i] if extra is None else min(max_len, text[i] + extra)
            starts = [k for k in range(budget - want + 1) if all(owner is None for owner in memory[k : k + want])]
            if not starts:
                break
            memory[starts[0] : starts[0] + want] = [i] * want
            inside.append(queue.pop(0))
        if queue:
            counts.append(len(inside))
    return sum(counts) / len(counts) if counts else 0.0, back, again


def test_promises_against_slow():
    rng = random.Random(7)
    for _ in range(150):
        reqs = [(rng.randint(1, 30), rng.randint(1, 30)) for _ in range(rng.randint(1, 25))]
        for extra in (None, 1, 3, 8, 30):
            fast = simulate_promise(reqs, 90, extra, max_len=60)
            running, back, again = slow(reqs, 90, extra, max_len=60)
            assert abs(fast["running"] - running) < 1e-9 and (fast["sent_back"], fast["read_again"]) == (back, again)


def test_whole_context_is_kvsim_max():
    ours, theirs = simulate_promise(SLICE, BUDGET, 8192), simulate(SLICE, "max", BUDGET)
    assert ours["running"] == theirs["running"] == 56 and ours["steps"] == theirs["iterations"]
    assert abs(ours["used"] - theirs["used"]) < 1e-12 and ours["sent_back"] == 0


def test_blocks_against_kvsim():
    for mark in (0.01, 0.0):
        ours, theirs = block_server(SLICE, BUDGET, mark), simulate(SLICE, "paged", BUDGET, watermark=mark)
        for a, b in (("running", "running"), ("used", "used"), ("sent_back", "preemptions"), ("read_again", "recomputed_tokens"), ("steps", "iterations")):
            assert abs(ours[a] - theirs[b]) < 1e-9, (mark, a, ours[a], theirs[b])
    # A small budget, so that requests are sent back often.
    ours, theirs = block_server(SLICE[:200], 40960, 0.0), simulate(SLICE[:200], "paged", 40960, watermark=0.0)
    assert ours["sent_back"] == theirs["preemptions"] > 5 and ours["steps"] == theirs["iterations"]


def test_place():
    table = [2, 5, 0]  # the drawing in the note
    assert [blocks.place(table, t) for t in (0, 15, 16, 40)] == [32, 47, 80, 8]


if __name__ == "__main__":
    for name, f in list(globals().items()):
        if name.startswith("test_"):
            f()
            print("ok", name)
