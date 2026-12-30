"""Runs every experiment in the multiple-access note and writes results.json.

    python3 experiment.py            # every section, about 10 minutes on two cores
    python3 experiment.py table csma # only these sections, merged into results.json

Each configuration runs with five seeds; the summary gives the mean, the
sample standard deviation and the min and max over seeds.
"""

from __future__ import annotations

import json
import platform
import statistics
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sims  # noqa: E402

SEEDS = [1, 2, 3, 4, 5]
SLOT_US = 51.2


def summary(xs):
    return {
        "mean": statistics.fmean(xs),
        "sd": statistics.stdev(xs) if len(xs) > 1 else 0.0,
        "min": min(xs),
        "max": max(xs),
    }


def aloha_job(args):
    mode, G, seed = args
    rng = np.random.default_rng([seed, int(G * 1000), mode == "pure"])
    return sims.aloha_sim(mode, G, 200_000, rng)


def ethernet_job(args):
    n, fb, cable, seed = args
    rng = np.random.default_rng([seed, n, fb, ["short", "long", "figure"].index(cable)])
    slots = 200_000  # 10.24 s of channel time at 10 Mb/s
    eff, wins, seq, drops = sims.ethernet_sim(n, fb, cable, slots, rng)
    runs = sims.run_lengths(seq)
    seconds = slots * SLOT_US * 1e-6
    share = wins / wins.sum()
    return {
        "eff": eff,
        "pps": len(seq) / seconds,
        "drops_per_s": drops / seconds,
        "mean_run": float(runs.mean()),
        "median_run": float(np.median(runs)),
        "p99_run": float(np.percentile(runs, 99)),
        "max_run": int(runs.max()),
        "share_cov": float(share.std() / share.mean()) if n > 1 else 0.0,
    }


def csma_job(args):
    kind, a, G, seed = args
    rng = np.random.default_rng([seed, int(G * 100), int(a * 1000), kind == "1persistent"])
    return sims.csma_sim(kind, G, a, 100_000, rng)


def dcf_job(args):
    n, seed = args
    rng = np.random.default_rng([seed, n, 80211])
    return sims.dcf_sim(n, sims.dcf_params(), 200_000, rng)


def run_aloha(pool):
    grid = [0.1, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0]
    rows = []
    for mode in ["pure", "slotted"]:
        for G in grid:
            xs = list(pool.map(aloha_job, [(mode, G, s) for s in SEEDS]))
            rows.append({"mode": mode, "G": G, "closed": sims.aloha_closed(mode, G), **summary(xs)})
    return rows


def run_csma(pool):
    rows = []
    for kind in ["nonpersistent", "1persistent"]:
        for a in [0.01, 0.1]:
            fine = [g / 100 for g in range(1, 3001)]
            best = max(fine, key=lambda g: sims.csma_closed(kind, g, a))
            for G in sorted({0.5, 1.0, 2.0, 5.0, round(best, 2)}):
                xs = list(pool.map(csma_job, [(kind, a, G, s) for s in SEEDS]))
                rows.append(
                    {"kind": kind, "a": a, "G": G, "closed": sims.csma_closed(kind, G, a), "is_peak": G == round(best, 2), **summary(xs)}
                )
    return rows


def run_ethernet(pool, cables=("short", "long"), sizes=(64, 1536), stations=(1, 2, 4, 8, 16, 24, 32, 64)):
    rows = []
    for cable in cables:
        for fb in sizes:
            for n in stations:
                rs = list(pool.map(ethernet_job, [(n, fb, cable, s) for s in SEEDS]))
                row = {
                    "cable": cable,
                    "frame_bytes": fb,
                    "n": n,
                    "max_pps": 1e6 / (sims.frame_slots(fb) * SLOT_US),
                    "metcalfe_boggs": sims.metcalfe_boggs(n, fb, sims.CABLES[cable]["c"]),
                }
                for k in rs[0]:
                    row[k] = summary([r[k] for r in rs])
                rows.append(row)
    return rows


def run_table(pool):
    """The table in the note: 64-byte frames, with the costs of its second figure."""
    return run_ethernet(pool, ["figure"], [64], [2, 8, 24, 64])


def run_dcf(pool):
    p = sims.dcf_params()
    rows = []
    for n in [2, 5, 10, 20, 30, 50]:
        rs = list(pool.map(dcf_job, [(n, s) for s in SEEDS]))
        b = sims.bianchi(n, p)
        rows.append(
            {
                "n": n,
                "bianchi_mbps": b["mbps"],
                "bianchi_p": b["p"],
                "sim_mbps": summary([r["mbps"] for r in rs]),
                "sim_p": summary([r["p"] for r in rs]),
            }
        )
    return {"params": p, "rows": rows}


SECTIONS = {"aloha": run_aloha, "csma": run_csma, "ethernet": run_ethernet, "table": run_table, "dcf": run_dcf}


def main():
    want = sys.argv[1:] or list(SECTIONS)
    path = Path(__file__).with_name("results.json")
    out = json.loads(path.read_text()) if path.exists() else {}
    out["machine"] = {"python": sys.version.split()[0], "numpy": np.__version__, "platform": platform.platform()}
    out["seeds"] = SEEDS
    with ProcessPoolExecutor(max_workers=2) as pool:
        for name in want:
            t0 = time.time()
            out[name] = SECTIONS[name](pool)
            out.setdefault("wall_s", {})
            if not isinstance(out["wall_s"], dict):
                out["wall_s"] = {}
            out["wall_s"][name] = round(time.time() - t0, 1)
            print(f"{name}: {out['wall_s'][name]} s", flush=True)
    path.write_text(json.dumps(out, indent=1))
    print("wrote results.json")


if __name__ == "__main__":
    main()
