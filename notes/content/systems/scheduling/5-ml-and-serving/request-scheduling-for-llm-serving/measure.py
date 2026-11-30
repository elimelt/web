"""Replays the Azure LLM inference traces through sim.py.

Run from notes/ (about 10 minutes on two cores):

    python3 content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/measure.py

Downloads the two one-hour Azure traces (Patel et al., Splitwise, ISCA 2024)
and Splitwise's published profiling data into work/notebook-data/, checks
their SHA-256, and writes next to this file:

  cost_model.json  the per-iteration medians the simulator interpolates
  results.json     every number the note quotes
  slice.json       the requests the figure replays
"""

import csv
import hashlib
import json
import math
import platform
import random
import statistics as st
import sys
import time
import urllib.request
from collections import defaultdict
from datetime import datetime
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sim import CostModel, MAX_BATCH_TOKENS, MAX_SEQS, simulate  # noqa: E402

HERE = Path(__file__).parent
WORK = Path("work/notebook-data/llm-scheduling")
AZURE = "https://raw.githubusercontent.com/Azure/AzurePublicDataset/master/data/"
SPLITWISE = "https://raw.githubusercontent.com/Mutinifni/splitwise-sim/main/data/perf_model.csv"
FILES = {
    "code": (AZURE + "AzureLLMInferenceTrace_code.csv", "54e9a6d2a4bd06ba1e060304b900abbc74cbea53de96506e60fe5bb4f2277fb6"),
    "conv": (AZURE + "AzureLLMInferenceTrace_conv.csv", "2f1e5b666d4e3055fdbba98598ce2ec307767b9064e03e2fa46676dbcc7d0bf8"),
    "perf": (SPLITWISE, "dbbe505d1d64fc4bd1ec03c50edf944643586de4f68a81e94cbd55dd5bdfbf41"),
}
HW = dict(model="llama2-70b", hardware="h100-80gb", tensor_parallel="4")
WINDOW_S = 600
MAX_LEN = 8192
SLO_TTFT, SLO_TPOT = 2.0, 0.1   # seconds; the attainment target used below
RATES = {"conv": [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0], "code": [0.25, 0.5, 1.0, 2.0, 3.0]}
HEADLINE = {"conv": 2.5, "code": 1.0}
SATURATE = 50.0  # req/s: every request is queued almost at once
SIGMAS = (0.5, 1.0)
SEEDS = (1, 2, 3)
CONFIGS = [("static", {}), ("fcfs", {}), ("sjf", {"oracle": True})] + \
    [("sjf", {"sigma": s}) for s in SIGMAS] + [("mixed", {}), ("chunked", {"chunk": 512}), ("chunked", {"chunk": 2048})]


def fetch(name):
    url, digest = FILES[name]
    path = WORK / url.rsplit("/", 1)[1]
    if not path.exists():
        WORK.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(url, path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise SystemExit(f"{path}: SHA-256 mismatch")
    return path


def cost_tables():
    """Medians of Splitwise's DGX-H100 runs of Llama-2-70B at tensor parallelism 4.
    Prefill time is grouped by batch tokens (prompt_size * batch_size), as
    SplitwiseSim's DatabasePerformanceModel does; decode time by batch size,
    from the sweep with 512-token prompts."""
    pf, dec = defaultdict(list), defaultdict(list)
    with open(fetch("perf")) as f:
        for r in csv.DictReader(f):
            if any(r[k] != v for k, v in HW.items()):
                continue
            p, b = int(r["prompt_size"]), int(r["batch_size"])
            pf[p * b].append(float(r["prompt_time"]))
            if p == 512:
                dec[b].append(float(r["token_time"]))
    return ({k: st.median(v) for k, v in sorted(pf.items())},
            {k: st.median(v) for k, v in sorted(dec.items())})


def load(name):
    rows = []
    with open(fetch(name)) as f:
        for r in csv.DictReader(f):
            t = datetime.strptime(r["TIMESTAMP"][:26], "%Y-%m-%d %H:%M:%S.%f")
            rows.append((t, int(r["ContextTokens"]), int(r["GeneratedTokens"])))
    t0 = rows[0][0]
    rows = [((t - t0).total_seconds(), p, o) for t, p, o in rows]
    dropped = sum(1 for _, p, o in rows if p + o > MAX_LEN)
    rows = [r for r in rows if r[1] + r[2] <= MAX_LEN]
    wins = []
    k = 0
    while rows[-1][0] >= (k + 1) * WINDOW_S:
        w = [r for r in rows if k * WINDOW_S <= r[0] < (k + 1) * WINDOW_S]
        wins.append([(a - k * WINDOW_S, p, o) for a, p, o in w])
        k += 1
    return wins, dropped


def scale(w, rate):
    """Stretch or compress arrival times so the window's mean rate is `rate`
    requests/s; the burst structure of the arrivals is kept."""
    s = (len(w) / WINDOW_S) / rate
    return [(a * s, p, o) for a, p, o in w]


def pct(xs, q):
    xs = sorted(xs)
    if not xs:
        return float("nan")
    k = (len(xs) - 1) * q
    lo = math.floor(k)
    hi = min(lo + 1, len(xs) - 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (k - lo)


def predictions(w, sigma, seed):
    rnd = random.Random(seed)
    return [o * math.exp(sigma * rnd.gauss(0, 1)) for _, _, o in w]


def kendall_tau(a, b, n=3000, seed=0):
    rnd = random.Random(seed)
    idx = rnd.sample(range(len(a)), min(n, len(a)))
    c = d = 0
    for x in range(len(idx)):
        for y in range(x + 1, len(idx)):
            i, j = idx[x], idx[y]
            s = (a[i] - a[j]) * (b[i] - b[j])
            c += s > 0
            d += s < 0
    return (c - d) / (c + d)


def metrics(recs, gaps, busy):
    ttft = [f - a for a, f, _, _ in recs]
    tpot = [(e - f) / (o - 1) for a, f, e, o in recs if o > 1]
    ok = sum(1 for a, f, e, o in recs if f - a <= SLO_TTFT and (o == 1 or (e - f) / (o - 1) <= SLO_TPOT))
    span = max(e for _, _, e, _ in recs) - min(a for a, _, _, _ in recs)
    return dict(
        ttft_p50=pct(ttft, 0.5), ttft_p99=pct(ttft, 0.99),
        tpot_p50=pct(tpot, 0.5), tpot_p99=pct(tpot, 0.99),
        tbt_p99=pct(gaps, 0.99), tbt_max=max(gaps) if gaps else 0.0,
        tok_s=sum(o for *_, o in recs) / span,
        slo=ok / len(recs),
        util=busy / span,
    )


def run(job):
    trace, wi, rate, policy, opts, seed = job
    w = scale(WINDOWS[trace][wi], rate)
    keys = None
    if policy == "sjf" and not opts.get("oracle"):
        keys = predictions(w, opts["sigma"], seed * 1000 + wi)
    recs, gaps, busy = simulate(w, policy, COST, chunk=opts.get("chunk", 512), keys=keys)
    return job, metrics(recs, gaps, busy)


def label(policy, opts):
    if policy == "sjf":
        return "sjf-oracle" if opts.get("oracle") else f"sjf-sigma{opts['sigma']}"
    if policy == "chunked":
        return f"chunked-{opts['chunk']}"
    return policy


PF, DEC = cost_tables()
COST = CostModel(PF, DEC)
WINDOWS, DROPPED = {}, {}
for _n in ("code", "conv"):
    WINDOWS[_n], DROPPED[_n] = load(_n)


def main():
    t_start = time.time()
    jobs = []
    for trace in ("conv", "code"):
        for rate in RATES[trace] + [SATURATE]:
            for wi in range(len(WINDOWS[trace])):
                for policy, opts in CONFIGS:
                    seeds = SEEDS if (policy == "sjf" and not opts.get("oracle")) else (0,)
                    for seed in seeds:
                        jobs.append((trace, wi, rate, policy, opts, seed))
    with Pool(2) as pool:
        out = pool.map(run, jobs, chunksize=4)

    # aggregate: per (trace, rate, label) the median over windows (and seeds)
    # of each metric, plus the min and max
    agg = defaultdict(lambda: defaultdict(list))
    for (trace, wi, rate, policy, opts, seed), m in out:
        for k, v in m.items():
            agg[(trace, rate, label(policy, opts))][k].append(v)
    table = {}
    for (trace, rate, lab), ms in agg.items():
        table.setdefault(trace, {}).setdefault(str(rate), {})[lab] = {
            k: dict(median=st.median(v), min=min(v), max=max(v), n=len(v)) for k, v in ms.items()}

    # capacity: per window, the highest rate (linear interpolation on the rate
    # grid) at which at least 90% of requests meet both SLOs
    per = defaultdict(dict)
    for (trace, wi, rate, policy, opts, seed), m in out:
        if rate != SATURATE:
            per[(trace, label(policy, opts), wi)].setdefault(rate, []).append(m["slo"])
    cap = {}
    for (trace, lab, wi), byrate in per.items():
        pts = sorted((r, st.mean(v)) for r, v in byrate.items())
        c = 0.0
        if pts[0][1] >= 0.9:
            c = pts[-1][0]
            for (r0, a0), (r1, a1) in zip(pts, pts[1:]):
                if a1 < 0.9:
                    c = r0 + (r1 - r0) * (a0 - 0.9) / (a0 - a1)
                    break
        cap.setdefault(trace, {}).setdefault(lab, []).append(c)
    capacity = {t: {lab: dict(median=st.median(v), min=min(v), max=max(v), per_window=v) for lab, v in d.items()} for t, d in cap.items()}

    taus = {s: kendall_tau([o for w in WINDOWS["conv"] for _, _, o in w],
                           [x for wi, w in enumerate(WINDOWS["conv"]) for x in predictions(w, s, 1000 + wi)])
            for s in SIGMAS}
    traces = {n: dict(windows=len(w), requests=[len(x) for x in w], dropped=DROPPED[n],
                      mean_prompt=st.mean(p for x in w for _, p, _ in x),
                      mean_output=st.mean(o for x in w for _, _, o in x),
                      median_output=st.median(o for x in w for _, _, o in x))
              for n, w in WINDOWS.items()}
    res = dict(
        settings=dict(max_seqs=MAX_SEQS, max_batch_tokens=MAX_BATCH_TOKENS, window_s=WINDOW_S,
                      max_len=MAX_LEN, slo_ttft_s=SLO_TTFT, slo_tpot_s=SLO_TPOT, hw=HW,
                      rates=RATES, headline=HEADLINE, saturate=SATURATE, sigmas=SIGMAS, seeds=SEEDS),
        cost_model=dict(prefill_ms=PF, decode_ms=DEC),
        kendall_tau=taus, traces=traces, table=table, capacity=capacity,
        env=dict(python=platform.python_version(), machine=platform.machine(),
                 wall_s=round(time.time() - t_start, 1)),
    )
    (HERE / "results.json").write_text(json.dumps(res, indent=1, sort_keys=True) + "\n")
    (HERE / "cost_model.json").write_text(json.dumps(dict(prefill_ms=PF, decode_ms=DEC), indent=1) + "\n")
    print(f"wrote results.json in {time.time() - t_start:.0f} s")


if __name__ == "__main__":
    main()
