"""Turns the raw decode timings and the Azure trace into the figure's data and
the numbers the note quotes.

Run from notes/ after decode_bench.py has written raw/run-*.json:

    python3 content/ml/serving-systems/batching-experiments/summarize.py RAW_DIR WORK_DIR

WORK_DIR caches the Azure LLM inference conversation trace (Patel et al.,
Splitwise, ISCA 2024), downloaded from its canonical home on GitHub and
checked against its SHA-256. Writes, beside this file:

  cost_model.json   per-batch dense times, the attention slope and fit checks
  results.json      simulated metrics quoted in the note
and, for the figure:
  quartz-site/plugins/mdx/src/components/decode-batching/cost.ts
  quartz-site/plugins/mdx/src/components/decode-batching/trace.ts
  quartz-site/plugins/mdx/test/decode-batching.fixture.json
"""

import csv
import glob
import hashlib
import json
import random
import statistics as st
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from sim import metrics, poisson, simulate  # noqa: E402

NOTES = HERE.parents[3]
COMP = NOTES / "quartz-site/plugins/mdx/src/components/decode-batching"
FIXTURE = NOTES / "quartz-site/plugins/mdx/test/decode-batching.fixture.json"
TRACE = ("https://raw.githubusercontent.com/Azure/AzurePublicDataset/master/data/AzureLLMInferenceTrace_conv.csv",
         "2f1e5b666d4e3055fdbba98598ce2ec307767b9064e03e2fa46676dbcc7d0bf8")
SAMPLE = 2000
BMAX = 64
# The figure's experiment: model.ts REQUESTS and SEEDS.
REQUESTS, SEEDS = 500, (1, 2, 3)
# (arrival rate, batch cap) cases the note quotes.
CASES = [(2.0, 16), (2.0, 64), (0.1, 16), (0.4, 16), (2.0, 8), (2.0, 32)]


def trace(work):
    path = Path(work) / "AzureLLMInferenceTrace_conv.csv"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(TRACE[0], path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != TRACE[1]:
        raise SystemExit(f"{path}: SHA-256 mismatch")
    with open(path) as f:
        return [(int(r["ContextTokens"]), int(r["GeneratedTokens"])) for r in csv.DictReader(f)]


def cost_model(raw):
    runs = [json.load(open(p)) for p in sorted(glob.glob(f"{raw}/run-*.json"))]
    meta = runs[0]["meta"]
    table = {}   # (backend, kind, b, c) -> list of per-run medians
    for r in runs:
        for row in r["rows"]:
            table.setdefault((row["backend"], row["kind"], row["batch"], row["context"]), []).append(row["median_s"])
    med = {key: st.median(v) for key, v in table.items()}
    dense_b = sorted({k[2] for k in table if k[1] == "dense"})
    ctx = next(k[3] for k in table if k[1] == "dense")
    per_b = []
    for b in dense_b:
        blas, skin = med[("blas", "dense", b, ctx)], med[("skinny", "dense", b, ctx)]
        best = "blas" if blas < skin else "skinny"
        per_b.append(dict(batch=b, blas_s=blas, skinny_s=skin, best=best,
                          best_runs=sorted(table[(best, "dense", b, ctx)])))
    # Attention slope: extra time over the dense sweep at the same batch size,
    # per extra cached token, fitted through the origin. The attention sweep
    # runs on OpenBLAS, so its base is the OpenBLAS dense time.
    pts = []
    for (be, kind, b, c), v in med.items():
        if kind != "attn":
            continue
        base = med[(be, "dense", b, ctx)]
        pts.append(dict(batch=b, context=c, extra_s=v - base, tokens=b * (c + 1) - b * (ctx + 1)))
    pts.sort(key=lambda p: (p["batch"], p["context"]))
    k = sum(p["extra_s"] * p["tokens"] for p in pts) / sum(p["tokens"] ** 2 for p in pts)
    for p in pts:
        p["fit_s"] = k * p["tokens"]
    # Dense time per batch size: the faster backend, minus the attention over
    # the sweep's short context, made nondecreasing in B (pool adjacent
    # violators, since a larger batch never needs less work), then linearly
    # interpolated to every integer batch size.
    xs = [p["batch"] for p in per_b]
    raw_y = [min(p["blas_s"], p["skinny_s"]) - k * p["batch"] * (ctx + 1) for p in per_b]
    blocks = []  # [sum, count]
    for y in raw_y:
        blocks.append([y, 1])
        while len(blocks) > 1 and blocks[-2][0] / blocks[-2][1] > blocks[-1][0] / blocks[-1][1]:
            s2, n2 = blocks.pop()
            blocks[-1][0] += s2
            blocks[-1][1] += n2
    ys = [b[0] / b[1] for b in blocks for _ in range(b[1])]
    for p, y0, y in zip(per_b, raw_y, ys):
        p["dense_raw_s"], p["dense_fit_s"] = y0, y
    dense = []
    for b in range(1, BMAX + 1):
        j = max(i for i, x in enumerate(xs) if x <= b)
        if xs[j] == b:
            dense.append(ys[j])
        else:
            w = (b - xs[j]) / (xs[j + 1] - xs[j])
            dense.append(ys[j] * (1 - w) + ys[j + 1] * w)
    pav_max_change = max(abs(a - b) for a, b in zip(raw_y, ys))
    return dict(meta=meta, runs=len(runs), sweep_context=ctx, per_batch=per_b, attn_points=pts,
                k_s_per_token=k, dense_s=dense, pav_max_change_s=pav_max_change)


def main():
    raw, work = sys.argv[1], sys.argv[2]
    pairs = trace(work)
    cm = cost_model(raw)
    rng = random.Random(2023)
    sample = rng.sample(pairs, SAMPLE)
    n = len(pairs)
    mean = lambda xs: sum(xs) / len(xs)
    d_all = sorted(d for _, d in pairs)
    cm["trace"] = dict(requests=n, mean_prompt=mean([p for p, _ in pairs]), mean_output=mean(d_all),
                       median_output=st.median(d_all), max_output=d_all[-1],
                       p90_output=d_all[int(0.9 * n)],
                       mean_pd=mean([p * d for p, d in pairs]), mean_d2=mean([d * d for _, d in pairs]),
                       sample=SAMPLE, sample_mean_output=mean([d for _, d in sample]),
                       sample_mean_prompt=mean([p for p, _ in sample]))
    json.dump(cm, open(HERE / "cost_model.json", "w"), indent=1)

    dense = cm["dense_s"]
    k = cm["k_s_per_token"]
    COMP.mkdir(parents=True, exist_ok=True)
    (COMP / "cost.ts").write_text(
        "// Generated by content/ml/serving-systems/batching-experiments/summarize.py from\n"
        "// decode_bench.py timings: seconds per decode iteration of the 294M-parameter\n"
        "// NumPy model on two cores, per batch size 1..64 without attention (dense),\n"
        "// and seconds per cached KV token (k). Do not edit by hand.\n"
        "import type { Cost } from \"./model\";\n\n"
        f"export const COST: Cost = {{\n  dense: {json.dumps(dense)},\n  k: {k!r},\n}};\n\n"
        f"/** Measured points: batch size, then median seconds on the faster backend for each run. */\n"
        f"export const MEASURED: [number, number[]][] = {json.dumps([[p['batch'], [round(x, 5) for x in p['best_runs']]] for p in cm['per_batch']])};\n\n"
        f"export const SWEEP_CONTEXT = {cm['sweep_context']};\n")
    flat = [x for pd in sample for x in pd]
    (COMP / "trace.ts").write_text(
        "// Generated by content/ml/serving-systems/batching-experiments/summarize.py: a\n"
        f"// seeded sample of {SAMPLE} (prompt, output) token counts from the Azure LLM inference\n"
        "// conversation trace (AzureLLMInferenceTrace_conv.csv), flattened. Do not edit by hand.\n"
        f"export const PAIRS: readonly number[] = {json.dumps(flat, separators=(',', ':'))};\n")

    # Fixture: explicit request lists, independent of the TypeScript generator.
    cases = []
    frng = random.Random(7)
    for lam, bmax, nreq in [(0.3, 16, 120), (1.0, 8, 150), (2.5, 32, 200), (50.0, 64, 300), (0.8, 1, 60)]:
        t = 0.0
        reqs = []
        for _ in range(nreq):
            t += frng.expovariate(lam)
            p, d = frng.choice(sample)
            reqs.append([t, p, d])
        for policy in ("static", "continuous"):
            first, finish, tot = simulate(reqs, cm["dense_s"], k, policy, bmax)
            cases.append(dict(policy=policy, bmax=bmax, reqs=reqs, first=first, finish=finish, totals=tot,
                              metrics=metrics(reqs, cm["dense_s"], k, policy, bmax)))
    # The figure's experiments for the cases the note quotes, with the
    # figure's own random streams, so the prose and the figure agree.
    spairs = [tuple(x) for x in sample]
    results = dict(requests=REQUESTS, seeds=list(SEEDS), cases=[])
    for lam, bmax in CASES:
        for policy in ("static", "continuous"):
            ms = [metrics(poisson(lam, REQUESTS, seed, spairs), cm["dense_s"], k, policy, bmax) for seed in SEEDS]
            avg = {key: sum(m[key] for m in ms) / len(ms) for key in ms[0]}
            spread = {key: [min(m[key] for m in ms), max(m[key] for m in ms)] for key in ms[0]}
            results["cases"].append(dict(rate=lam, bmax=bmax, policy=policy, mean=avg, seed_range=spread))
    # Static batching: expected longest output among B requests drawn from the trace.
    ds = sorted(d for _, d in pairs)
    def emax(b):
        n = len(ds)
        # E[max] = sum over x >= 0 of P(max > x) = sum_x (1 - F(x)^b)
        tot, j = 0.0, 0
        for x in range(ds[-1]):
            while j < n and ds[j] <= x:
                j += 1
            tot += 1 - (j / n) ** b
        return tot
    results["expected_longest_output"] = {b: emax(b) for b in (4, 8, 16, 32, 64)}
    cbar = (sum(p * d for p, d in sample) + sum(d * d for _, d in sample) / 2) / sum(d for _, d in sample)
    results["cbar_sample"] = cbar
    results["frontier"] = [dict(batch=b, step_s=cm["dense_s"][b - 1] + k * b * cbar,
                                tokens_per_s=b / (cm["dense_s"][b - 1] + k * b * cbar)) for b in range(1, BMAX + 1)]
    tr = cm["trace"]
    for c in (512 * 1024,):
        results["kv_batch"] = dict(capacity=c, weighted=tr["mean_output"] * c / (tr["mean_pd"] + tr["mean_d2"] / 2),
                                   simple=c / (tr["mean_prompt"] + tr["mean_output"] / 2),
                                   pd_vs_product=tr["mean_pd"] / (tr["mean_prompt"] * tr["mean_output"]))
    json.dump(results, open(HERE / "results.json", "w"), indent=1)
    FIXTURE.write_text(json.dumps(dict(dense=cm["dense_s"], k=k, cases=cases,
                                       experiments=[dict(rate=c["rate"], bmax=c["bmax"], policy=c["policy"], mean=c["mean"]) for c in results["cases"]])))
    print("k (us per token)", k * 1e6, "dense[0], dense[15], dense[63] (ms)",
          [round(cm["dense_s"][i] * 1e3, 1) for i in (0, 15, 63)])


if __name__ == "__main__":
    main()
