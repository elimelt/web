"""Checks floor.py by counting and by playing the overlap out, checks that
floors.json is current, and that both notes print the numbers it gives.

    python3 test_floor.py
"""
import json
from pathlib import Path

import floor as F

HERE = Path(__file__).parent
near = lambda a, b, tol=1e-9: abs(a / b - 1) < tol


def counted(rows, k, n, size):
    """Operations and distinct numbers touched, one at a time."""
    ops, touched = 0, set()
    for i in range(rows):
        for j in range(n):
            touched.add(("y", i, j))
            for a in range(k):
                touched |= {("x", i, a), ("w", a, j)}
                ops += 2
    return ops, size * len(touched)


def overlapped(flops, moved, peak, bandwidth, pieces=20000):
    """Two workers take pieces in order; arithmetic on a piece can start
    when that piece has arrived."""
    read = work = 0.0
    for _ in range(pieces):
        read += moved / pieces / bandwidth
        work = max(work, read) + flops / pieces / peak
    return work


def test_product():
    for rows, n, size in ((1, 7, 4), (3, 5, 2), (6, 6, 2)):
        assert F.product(rows, n, size) == counted(rows, n, n, size)


def test_overlap_reaches_the_floor():
    for rows in (1, 16, 64, 1024):
        work = F.product(rows, 16384, 4)
        assert near(overlapped(*work, *F.XEON), F.floor(*work, *F.XEON), 1e-3)


def test_ridge_rows():
    for n, size, m in ((16384, 4, F.XEON), (8192, 2, F.H100), (8192, 2, F.A100)):
        flops, moved = F.product(F.ridge_rows(n, size, *m), n, size)
        assert near(flops / m[0], moved / m[1])


def test_network_by_ring():
    """Sends in ring all-gathers of one layer: every GPU passes on every
    part but the one its neighbour started with."""
    gpus, tokens, width = 8, 2048, 8192
    part = tokens * width * 2 / gpus
    gather = sum(part for _ in range(gpus) for _ in range(gpus - 1))
    reduce = 2 * gather
    total = (gather + gather + reduce) * 80
    assert near(F.step(tokens)["network"], total / (gpus * 300e9))


def test_in_turn():
    """Adds up the operations of an iteration one by one, 80 layers of 4
    products, one attention and two exchanges."""
    for tokens in (256, 2048):
        t = 0.0
        for _ in range(80):
            for _ in range(4):
                read, work = 140e9 / 8 / 320 / 2e12, 2 * tokens * 70e9 / 8 / 320 / 280e12
                t += max(read, work)
            t += (80e9 - 140e9 / 8) / 80 / 2e12
            t += 2 * 2 * 7 * tokens * 8192 * 2 / (8 * 300e9)
        assert near(F.in_turn(tokens), t)


def test_saved():
    assert json.loads((HERE / "floors.json").read_text()) == json.loads(json.dumps(F.report()))


def printed():
    """What the notes say, made from the script."""
    r = F.report()
    ms = lambda t: f"{t:.0f} ms"
    steps = {(s["tokens"], s["link"], s["peak"]): s for s in r["steps"]}
    for s in steps.values():
        s["max"] = max(s[k] for k in ("memory", "compute", "network"))
    a, b = steps[256, "nvlink", 280], steps[2048, "nvlink", 280]
    ref = [f"| {n} | {ms(a[k])} | {ms(b[k])} |" for n, k in
           (("Memory", "memory"), ("Compute", "compute"), ("Network", "network"))]
    ref.append(f"| Most tokens/s, per GPU | {a['rate']:.0f} | {b['rate']:,.0f} |")
    for name, m in (("A100", F.A100), ("H100", F.H100)):
        ref.append(f"| {m[0] / 1e12:.0f} | {m[1] / 1e12:g} | {m[0] / m[1]:.0f} | {F.ridge_rows(8192, 2, *m):.0f} |")
    ref += [f"equal at {r['break_even']['280']:.0f} tokens", f"equal at {r['break_even']['312']:.0f}."]
    cpu = {c["rows"]: c for c in r["cpu"]}
    gpu = {g["tokens"]: g for g in r["gpu"]}
    card = steps[2048, "nic", 280]
    note = [f"in {ms(cpu[1]['hand'])}", f"in {ms(cpu[16]['hand'])}", f"up to {r['ridge_rows']['xeon']:.0f} rows",
            f"at least {ms(cpu[1024]['floor'])}",
            f"{cpu[2]['numpy']:.0f}, {cpu[4]['numpy']:.0f} and {ms(cpu[8]['numpy'])}",
            f"from {cpu[16]['hand']:.0f} to {ms(cpu[32]['hand'])}",
            f"at least {gpu[1]['us']:.1f} µs", f"256 tokens</Try> {gpu[256]['us']:.1f}",
            f"at {r['ridge_rows']['h100']:.0f} tokens", f"need {gpu[1024]['us']:.0f} µs",
            f"at least {ms(card['network'])}", f"Up to {r['break_even']['280']:.0f} tokens",
            f"products take {ms(b['compute'])}, reading the keys and values {b['memory'] - 8.75:.0f}, and the exchanges {b['network']:.0f}",
            f"about {round(b['in_turn'], -1):.0f} ms where the floor is {b['max']:.0f}, or {b['max'] / b['in_turn']:.0%} of the ceiling",
            f"comes to {256 / a['in_turn'] / (2048 / b['max']):.0%}",
            f"the other would take {sum(1e3 * w / p for w, p in zip(F.product(16, 16384, 4), F.XEON)):.0f}",
            f"{a['compute']:.0f} + {a['memory'] - 8.75:.0f} + {a['network']:.0f} = {ms(a['in_turn'])}"]
    sweep = {s["intensity"]: s for s in r["sweep"]}
    note += [f"{sweep[128.0]['share']:.0%} of its", f"{sweep[8.0]['share']:.0%} near balance",
             f"it got {sweep[1.0]['share']:.0%}", f"have given {sweep[1.0]['share_in_turn']:.0%}",
             f"at {r['ridge']['xeon_stream']:.0f} FLOP per byte", f"figure's {int(r['ridge']['xeon_read'])} comes",
             f"so {r['ridge']['h100'] / r['ridge']['xeon_read']:.0f} times more arithmetic"]
    seen = json.loads((HERE / "results/stacks.json").read_text())["seen"]
    for rows in ("2", "16", "1024"):
        c, k = (next(v for f, v in seen[rows].items() if part in f) for part in ("itcopy", "sgemm_kernel"))
        note.append(f"| {int(rows):,} | {c} of 30 | {k} of 30 |")
    return {"roofline-reference.md": ref, "performance-modeling.mdx": note}


def test_notes():
    for name, wanted in printed().items():
        text = next(p for p in (HERE.parent / name, HERE.parent / (name + "x")) if p.exists()).read_text().replace("\u00a0", " ")
        for w in wanted:
            assert w in text, f"{name} lacks: {w}"


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("ok", name)
