"""Writes planner-fixtures.json: planner.py's outputs on a seeded random grid
of configurations plus the published ones, which the browser figure's
TypeScript port must reproduce
(src/figures/ml/training-systems/distributed/composing-parallelism/divide-cluster/planner.ts).

Run: python make_fixtures.py
"""
import json
import os
import random

from planner import PUBLISHED, plan

HERE = os.path.dirname(os.path.abspath(__file__))


def sig(x, n=6):
    if isinstance(x, float):
        return float(f"{x:.{n}g}")
    return x


def summarize(r):
    mem = r["memory"]
    return dict(
        ok=r["ok"], n_errors=len(r["errors"]), dp=r["dp"], microbatches=r["microbatches"], memory_stage=r["memory_stage"],
        memory={k: sig(mem[k]) for k in ("weights", "grads", "optimizer", "activations", "total")}, oom=r["oom"],
        comm={ax: dict(bytes=sig(e["bytes"]), time=sig(e["time"]), exposed=sig(e["exposed"]), link=e["link"])
              for ax, e in r["comm"].items()},
        time={k: sig(v) for k, v in r["time"].items()}, mfu=sig(r["mfu"]), hfu=sig(r["hfu"]),
        tokens_per_s=sig(r["tokens_per_s"]),
        ep_comm_to_compute=None if r["ep_comm_to_compute"] is None else sig(r["ep_comm_to_compute"]),
    )


def grid(n=90, seed=7):
    rng = random.Random(seed)
    out = []
    while len(out) < n:
        model = rng.choice(["llama3-8b", "llama3-70b", "llama3-405b", "deepseek-v3"])
        moe = model == "deepseek-v3"
        tp = rng.choice([1, 2, 4, 8, 16])
        cp = rng.choice([1, 1, 2, 4])
        pp = rng.choice([1, 2, 4, 8, 16])
        dp = rng.choice([1, 2, 4, 8, 16, 32, 64])
        world = tp * cp * pp * dp
        if world > 32768 or world < 8:
            continue
        ep = rng.choice([1, 8, 16, 32, 64]) if moe else 1
        mb = rng.choice([1, 2])
        seq = rng.choice([2048, 4096, 8192, 32768])
        mpp = rng.choice([1, 2, 4, 8, 16, 32])
        gb = dp * mb * mpp
        sched = rng.choice(["1f1b", "interleaved", "dualpipe"])
        cfg = dict(model=model, gpu=rng.choice(["h100", "h800"]),
                   precision=rng.choice(["bf16", "fp8-dsv3"] if moe else ["bf16", "llama3", "fp32"]),
                   world=world, tp=tp, cp=cp, pp=pp, ep=ep, seq=seq, global_batch=gb, micro_batch=mb,
                   zero=rng.choice([0, 1, 2, 3]), recompute=rng.choice(["none", "selective", "full"]),
                   schedule=sched, v=rng.choice([1, 2, 4]), order=rng.choice(["dp-pp", "pp-dp"]),
                   efficiency=rng.choice([0.4, 0.55, 0.7]), overlap_ep=rng.random() < 0.3,
                   tp_style=rng.choice(["megatron", "megatron", "dtensor"]), shard=rng.choice([0, 0, 2, 8]))
        out.append(cfg)
    return out


def main():
    cases = [dict(name=n, cfg=c) for n, c in PUBLISHED.items()]
    cases += [dict(name=f"grid-{i}", cfg=c) for i, c in enumerate(grid())]
    for c in cases:
        c["out"] = summarize(plan(c["cfg"]))
    with open(os.path.join(HERE, "planner-fixtures.json"), "w") as f:
        json.dump(cases, f, separators=(",", ":"))
    ok = sum(c["out"]["ok"] for c in cases)
    print(f"{len(cases)} cases, {ok} valid, {sum(c['out']['oom'] for c in cases)} out of memory")


if __name__ == "__main__":
    main()
