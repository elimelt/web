"""Every number about promises and blocks in the note, and the figure's data.

    python3 content/ml/serving-systems/memory-management/measure_promises.py

Run from notes/. Takes about a minute on one core. Reads the Azure
conversation trace (measure.py downloads it and checks its hash), replays its
five full 10-minute windows and writes promises.json here and data.json beside the figure.
"""

import json
import platform
import statistics as st
import sys
from collections import deque
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import blocks  # noqa: E402
from kvsim import simulate  # noqa: E402
from measure import KV_BUDGET_GIB, MODEL, kv_bytes_per_token, load, params, windows  # noqa: E402
from promises import simulate_promise  # noqa: E402

FIGURE = HERE.parents[3] / "src/figures/ml/serving-systems/memory-management/room/data.json"
EXTRAS = [64, 128, 256, 512, 768, 1024, 2048, 4096, 8192]
# The figure draws the server after this many steps of the first window.
SNAPSHOT = 700
BUDGET = KV_BUDGET_GIB * 2**30 // kv_bytes_per_token(MODEL)


class Request:
    def __init__(self, prompt, answer):
        self.prompt, self.length, self.final, self.table = prompt, prompt, prompt + answer, []


def block_server(reqs, budget, watermark, stop=None):
    """blocks.py in a loop, with the step order of kvsim.py."""
    n = budget // blocks.BLOCK
    free, waiting, running = list(range(n)), deque(Request(*r) for r in reqs), []
    keep = int(watermark * n)
    steps = full = total = used = sent = again = 0
    while waiting or running:
        before = len(waiting)
        blocks.write_tokens(running, waiting, free)
        back = len(waiting) - before
        sent += back
        again += sum(waiting[i].length for i in range(back))
        for r in running:
            if r.length == r.final:
                free.extend(r.table)
        running = [r for r in running if r.length < r.final]
        if not back:
            blocks.admit(running, waiting, free, keep)
        steps += 1
        if steps == stop:
            # Drawn one after the other. In memory a request's blocks can lie anywhere.
            out, at = [], 0
            for r in running:
                out.append([at, r.prompt, r.length - r.prompt, blocks.BLOCK * len(r.table) - r.length])
                at += blocks.BLOCK * len(r.table)
            return out
        if waiting:
            full += 1
            total += len(running)
            used += sum(r.length for r in running)
    return {"running": total / full, "used": used / full / budget, "sent_back": sent, "read_again": again, "steps": steps}


def summary(runs, sizes):
    pick = lambda f: [f(r, n) for r, n in zip(runs, sizes)]  # noqa: E731
    running = pick(lambda r, n: r["running"])
    return {
        "running": st.mean(running),
        "running_range": [min(running), max(running)],
        "used": st.mean(pick(lambda r, n: r["used"])),
        **({"promised": st.mean(pick(lambda r, n: r["promised"]))} if "promised" in runs[0] else {}),
        "sent_back_per_100": st.mean(pick(lambda r, n: 100 * r["sent_back"] / n)),
        "read_again_per_request": st.mean(pick(lambda r, n: r["read_again"] / n)),
    }


def from_kvsim(w, kind, **kw):
    r = simulate(w, kind, BUDGET, **kw)
    return {"running": r["running"], "used": r["used"], "sent_back": r["preemptions"], "read_again": r["recomputed_tokens"]}


def main():
    ws = [w for w, _ in windows(load("conv"), MODEL["max_len"])]
    sizes = [len(w) for w in ws]
    rows = {}
    shots = {}
    for x in [*EXTRAS, None]:
        runs = [simulate_promise(w, BUDGET, x, snapshot_at=SNAPSHOT) for w in ws]
        name = "exact length" if x is None else f"promise {x}"
        rows[name], shots[name] = summary(runs, sizes), runs[0]["snapshot"]
    rows["doubling"] = summary([from_kvsim(w, "double") for w in ws], sizes)
    for block in (16, 64):
        for mark in (0.01, 0.0):
            rows[f"blocks {block}, {mark:.0%} kept free"] = summary(
                [from_kvsim(w, "paged", block=block, watermark=mark) for w in ws], sizes)
    # Other mixes of prompt and answer, made from the same requests.
    mixes = {"answers x5": lambda c, g: (c, 5 * g), "prompt and answer swapped": lambda c, g: (g, c)}
    for name, f in mixes.items():
        mws = [[r for r in (f(c, g) for c, g in w) if sum(r) <= MODEL["max_len"]] for w in ws]
        ms = [len(w) for w in mws]
        for mark in (0.0, 0.01):
            rows[f"{name}, blocks 16, {mark:.0%} kept free"] = summary([from_kvsim(w, "paged", block=16, watermark=mark) for w in mws], ms)
        rows[f"{name}, exact length"] = summary([simulate_promise(w, BUDGET, None) for w in mws], ms)
    for k, r in rows.items():
        print(f"{k:50} running {r['running']:6.1f}  used {r['used']:.3f}  sent back {r['sent_back_per_100']:7.2f}  read again {r['read_again_per_request']:8.1f}")

    p, _ = params(MODEL)
    b = kv_bytes_per_token(MODEL)
    answers = sorted(g for w in ws for _, g in w)
    prompts = [c for w in ws for c, _ in w]
    # One step reads every weight and every K,V once from an H100's memory at
    # 3.35 TB/s, its data-sheet rate. Tokens per second follow from that.
    bus = 3.35e12
    read_ms = lambda row: 1e3 * (2 * p + rows[row]["used"] * KV_BUDGET_GIB * 2**30) / bus  # noqa: E731
    slow, fast = read_ms("blocks 16, 0% kept free"), read_ms("promise 8192")
    more = rows["blocks 16, 0% kept free"]["running"] / rows["promise 8192"]["running"]
    speed = lambda row: rows[row]["running"] / read_ms(row)  # noqa: E731
    gain = lambda new, old: {"requests": rows[new]["running"] / rows[old]["running"], "tokens_per_second": speed(new) / speed(old)}  # noqa: E731
    # OPT-13B, the model of the 2023 paper's comparison: 40 layers, width 5,120,
    # one KV head per query head, 13 billion weights.
    opt = 2 * 5120 * 40 * 2
    table = 2 * MODEL["vocab"] * MODEL["dim"]
    sums = {
        "step_ms_promise_8192": fast,
        "step_ms_blocks": slow,
        "step_ratio": slow / fast,
        "requests_ratio": more,
        "tokens_per_second_ratio": more * fast / slow,
        "blocks_over_exact": gain("blocks 16, 0% kept free", "exact length"),
        "blocks_over_exact_swapped": gain("prompt and answer swapped, blocks 16, 0% kept free", "prompt and answer swapped, exact length"),
        "opt13b_kv_bytes_per_token": opt,
        "opt13b_recompute_us": 2 * 13e9 / 312e12 * 1e6,
        "opt13b_load_us": opt / 32e9 * 1e6,
        "opt13b_recompute_over_load": (2 * 13e9 / 312e12) / (opt / 32e9),
        "recompute_over_load_without_token_tables": (2 * (p - table) / 312e12) / (b / 32e9),
        "kv_bytes_per_token": b,
        "budget_tokens": BUDGET,
        "weights_gib": 2 * p / 2**30,
        "h100_left_gib": 81559 / 1024 - 2 * p / 2**30 - KV_BUDGET_GIB,
        "requests_1024_1024_at_best": BUDGET / 1536,
        "requests_1024_1024_reserved": BUDGET / 2048,
        "requests_reserving_8192": BUDGET / 8192,
        "requests_1024_1024_32_heads": BUDGET / 4 / 1536,
        "recompute_us_per_token_a100": 2 * p / 312e12 * 1e6,
        "load_us_per_token_pcie4": b / 32e9 * 1e6,
        "recompute_over_load": (2 * p / 312e12) / (b / 32e9),
        "log_12330_blocks_gib": 5691 * 16 * b / 2**30,
        "requests": sum(sizes),
        "prompt_mean": st.mean(prompts),
        "answer_mean": st.mean(answers),
        "answer_median": st.median(answers),
        "answers_over_128": sum(a > 128 for a in answers) / len(answers),
        "answers_over_512": sum(a > 512 for a in answers) / len(answers),
        "answer_longest": answers[-1],
    }
    for k, v in sums.items():
        print(f"{k:32} {v:,.4g}" if isinstance(v, float) else f"{k:32} {v}")
    env = {"python": platform.python_version(), "platform": platform.platform()}
    (HERE / "promises.json").write_text(json.dumps({"env": env, "snapshot_step": SNAPSHOT, "sums": sums, "rows": rows}, indent=1) + "\n")

    def state(name, row, shot):
        r = rows[row]
        return {"name": name, "running": round(r["running"]), "used": round(r["used"], 3),
                "back": round(r["sent_back_per_100"], 1), "again": round(r["read_again_per_request"]), "requests": shot}

    states = [state(str(x), f"promise {x}", shots[f"promise {x}"]) for x in EXTRAS]
    states.append(state("exact", "exact length", shots["exact length"]))
    states.append(state("blocks", "blocks 16, 0% kept free", block_server(ws[0], BUDGET, 0.0, stop=SNAPSHOT)))
    for s in states:
        print(s["name"], "drawn:", len(s["requests"]), "mean:", s["running"])
    if FIGURE.parent.exists():
        FIGURE.write_text(json.dumps({"budget": BUDGET, "states": states}, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
