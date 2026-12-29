"""What the note says about zstd's build, and the schedules it draws.

    python3 -I ninja_rules.py            the numbers
    python3 -I ninja_rules.py --draw     zstd-schedules.json, for the figure

List schedules of zstd's 124 build commands on 8 workers, from the command
times recorded in raw/zstd-graph.json (three builds, December 2026). It is a
simulation: no build ran with 8 workers.
"""

import json
import os
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from listsched import bottom_level, list_schedule, topo

WORKERS = 8
DRAWN = 1  # the second build: its times are the median of the three under every rule
LONG = {
    "lib/CMakeFiles/libzstd_shared.dir/src-zstd/lib/compress/zstd_lazy.c.o": "zstd_lazy",
    "lib/CMakeFiles/libzstd_static.dir/src-zstd/lib/compress/zstd_lazy.c.o": "zstd_lazy",
    "fuzzer.c.o": "fuzzer",
    "zstreamtest.c.o": "zstreamtest",
}

graph = json.load(open(os.path.join(HERE, "raw", "zstd-graph.json")))
tasks = graph["tasks"]
n = len(tasks)
succ, pred = [[] for _ in tasks], [[] for _ in tasks]
for a, b in graph["deps"]:
    succ[a].append(b)
    pred[b].append(a)
npred = [len(p) for p in pred]
seq = topo(n, succ, npred)
real = [t["rule"] != "phony" for t in tasks]
commands = bottom_level(seq, succ, [int(r) for r in real])
times = [[t["ms"][run] for t in tasks] for run in range(3)]
seconds = [bottom_level(seq, succ, ms) for ms in times]
long_ones = {next(i for i, t in enumerate(tasks) if t["output"].endswith(end)): name for end, name in LONG.items()}

in_file = [[(v,) for v in range(n)]] * 3
by_commands = [[(-commands[v], v) for v in range(n)]] * 3
by_seconds = [[(-chain[v], v) for v in range(n)] for chain in seconds]


def to_front(keys, chosen):
    """The same priorities with some commands, and the phony statements they wait for, ahead of everything."""
    front, todo = set(chosen), list(chosen)
    while todo:
        for u in pred[todo.pop()]:
            assert not real[u]
            front.add(u)
            todo.append(u)
    return [[(v not in front, *key[v]) for v in range(n)] for key in keys]


def schedules(keys):
    return [list_schedule(n, succ, npred, times[run], WORKERS, keys[run]) for run in range(3)]


def ends(keys):
    """The median end in seconds, then the end in each of the three builds."""
    each = [end / 1000 for end, _, _ in schedules(keys)]
    return f"{statistics.median(each):5.2f}  [{', '.join(f'{end:.2f}' for end in each)}]"


def main():
    print(sum(real), "commands,", sum(ms[v] < 500 for ms in times[DRAWN:DRAWN + 1] for v in range(n) if real[v]), "of them under 0.5 s")
    for run in range(3):
        # In every build these four are the longest commands and head the longest chains.
        for of in (times[run], seconds[run]):
            assert set(sorted((v for v in range(n) if real[v]), key=lambda v: -of[v])[:4]) == set(long_ones)
        rest = max(times[run][v] for v in range(n) if v not in long_ones)
        print(f"build {run + 1}:", ", ".join(f"{name} {times[run][v] / 1000:.2f}" for v, name in long_ones.items()), f"s, the next {rest / 1000:.2f} s")
    low = [max(sum(times[run]) / WORKERS, max(seconds[run])) for run in range(3)]
    print(f"{statistics.median(low) / 1000:5.2f}  the work divided by {WORKERS}, longer than any chain")
    assert all(sum(times[run]) / WORKERS > max(seconds[run]) for run in range(3))

    for name, keys in (("in the file", in_file), ("chain in commands", by_commands), ("chain in seconds", by_seconds)):
        runs = schedules(keys)
        assert sorted(end for end, _, _ in runs)[1] == runs[DRAWN][0]
        late = ", ".join(f"{long_ones[v]} {runs[DRAWN][1][v] / 1000:.1f}" for v in long_ones)
        print(f"{ends(keys)}  {name}   starts: {late}")
    # One long command in front can help in one build and hurt in another; all four help in each.
    for name, keys in (("in the file", in_file), ("chain in commands", by_commands)):
        for v in long_ones:
            print(f"{ends(to_front(keys, [v]))}  {name}, but {long_ones[v]} first ({commands[v]} commands)")
        print(f"{ends(to_front(keys, list(long_ones)))}  {name}, but all four first")


def draw():
    """For each rule the end in ms and [worker, start, ms] of every command, then the four long ones by name."""
    out = {}
    for name, keys in (("file", in_file), ("commands", by_commands), ("seconds", by_seconds)):
        end, start, worker = schedules(keys)[DRAWN]
        bar = lambda v: [worker[v], start[v], times[DRAWN][v]]
        out[name] = {
            "end": end,
            "bars": [bar(v) for v in range(n) if real[v] and v not in long_ones],
            "long": [[long_ones[v], *bar(v)] for v in long_ones],
        }
    print("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v, separators=(',', ':'))}" for k, v in out.items()) + "\n}")


draw() if "--draw" in sys.argv else main()
