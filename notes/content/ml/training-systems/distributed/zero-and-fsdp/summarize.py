"""Summarize the FSDP2 traces and timing runs.

Run from notes/:
  python3 content/ml/training-systems/distributed/zero-and-fsdp/summarize.py

Reads runs/trace-*.json and runs/overlap-*.json, checks that every rank
recorded the same sequence of events, checks bytes sent against the
collective formulas and peak parameter memory against the closed forms,
and writes results.json and replay.json (rank 0's events) beside this script.
"""

import json
import pathlib
import statistics as st

HERE = pathlib.Path(__file__).resolve().parent
RUNS = HERE / "runs"
FIG = HERE / "replay.json"

CONFIGS = [(r, p) for r in ("true", "false") for p in ("off", "default", "explicit")]

# Recorded later, for the note's table: not in the figure's replay data.
MORE = [("true", "explicit2"), ("2", "default")]


def load(name):
    return json.loads((RUNS / name).read_text())


def seq(rank):
    return [(e["kind"], e["unit"], e.get("prefetch_by")) for e in rank["events"]]


def collectives(rank):
    """(kind, unit, numel, dtype, ranks, payload bytes, bytes sent) per collective."""
    out, start = [], None
    for e in rank["events"]:
        if e["kind"].endswith("_start") and e["kind"][:2] in ("ag", "rs", "ar"):
            start = e
        elif e["kind"].endswith("_end") and e["kind"][:2] in ("ag", "rs", "ar"):
            payload = e.get("out_bytes") or e.get("in_bytes")
            out.append((e["kind"][:2], e["unit"], start["numel"], start["dtype"], start["ranks"], payload, e["sent"]))
    return out


# Bytes a rank writes for one gloo collective over n ranks on a payload of S
# bytes (output of an all-gather, input of a reduce-scatter or all-reduce):
# measured in parallelism/collective_bytes.py for n = 4 and checked here for
# every call. All-gather sends the ring amount (n-1)/n S; gloo's
# reduce-scatter and all-reduce both send 2(n-1)/n S.
FACTOR = {"ag": lambda n: (n - 1) / n, "rs": lambda n: 2 * (n - 1) / n, "ar": lambda n: 2 * (n - 1) / n}


def unit_bytes(rank, elem=4):
    return {u: sum(p["padded_sharded_numel"] for p in v["params"]) * rank["world"] * elem for u, v in rank["units"].items()}


def peak_formulas(U, L):
    """Closed forms for the peak of unsharded parameters plus live flat
    all-gather buffers, in bytes, for the root unit (never resharded after
    forward) and L blocks of U["blocks.i"] bytes each."""
    Ur, Ub = U["root"], U["blocks.0"]
    return {
        ("true", "off"): max(2 * Ur + Ub, Ur + 2 * Ub),
        ("true", "default"): max(2 * Ur + Ub, Ur + 2 * Ub),
        ("true", "explicit"): Ur + 3 * Ub,
        ("true", "explicit2"): Ur + 4 * Ub,
        ("2", "default"): Ur + (2 + L / 2) * Ub,
        ("false", "off"): Ur + (L + 1) * Ub,
        ("false", "default"): Ur + (L + 1) * Ub,
        ("false", "explicit"): Ur + (L + 1) * Ub,
    }


def on_a_gpu(rank):
    """Bytes a GPU sets aside for full weights. PyTorch's allocator never hands
    memory freed on one stream to another. The separate tensors are allocated on
    the stream that computes, the flat buffers on the one that gathers, so the
    peaks of the two add up, whenever they fall."""
    mem = [e["mem"] for e in rank["events"]]
    return max(m["unsharded"] + m.get("partial", 0) for m in mem) + max(m["ag_buf"] for m in mem)


def gpu_formulas(U, L):
    Ur, Ub = U["root"], U["blocks.0"]
    return {
        ("true", "off"): Ur + 3 * Ub,
        ("true", "default"): Ur + 3 * Ub,
        ("true", "explicit"): Ur + 3 * Ub,
        ("true", "explicit2"): Ur + 4 * Ub,
        ("2", "default"): Ur + (3 + L / 2) * Ub,
        ("false", "off"): Ur + (L + 2) * Ub,
        ("false", "default"): Ur + (L + 2) * Ub,
        ("false", "explicit"): Ur + (L + 2) * Ub,
    }


def main():
    res = {"configs": {}, "byte_checks": {}, "overlap": {}}
    fig = {"units": None, "configs": {}}
    for r, p in CONFIGS + MORE:
        d = load(f"trace-reshard-{r}-prefetch-{p}.json")
        ranks = d["ranks"]
        same = all(seq(x) == seq(ranks[0]) for x in ranks)
        # Parameter memory is identical on every rank: the sharded storage is
        # padded to the same size everywhere. The sharded gradient is not: it
        # is a view of the unpadded shard, so the last rank's is smaller when
        # a dim-0 size is not divisible by the world size.
        strip = lambda x: [{k: v for k, v in e["mem"].items() if k != "grad"} for e in x["events"]]
        mem_same = all(strip(x) == strip(ranks[0]) for x in ranks)
        r0 = ranks[0]
        U = unit_bytes(r0)
        L = sum(1 for u in U if u.startswith("blocks."))
        held = [e["mem"]["unsharded"] + e["mem"]["ag_buf"] + e["mem"].get("partial", 0) for e in r0["events"]]
        bwd_i = next(i for i, e in enumerate(r0["events"]) if e["kind"] == "loss")
        coll = collectives(r0)
        ag = [c for c in coll if c[0] == "ag"]
        rs = [c for c in coll if c[0] == "rs"]
        sharded = r0["events"][0]["mem"]["sharded"]
        cfg = {
            "event_order_identical_on_all_ranks": same,
            "memory_identical_on_all_ranks": mem_same,
            "n_events": len(r0["events"]),
            "sharded_param_bytes": sharded,
            "peak_held_bytes": max(held),
            "peak_held_forward_bytes": max(held[: bwd_i + 1]),
            "peak_held_backward_bytes": max(held[bwd_i:]),
            "peak_formula_bytes": peak_formulas(U, L)[(r, p)],
            "gpu_bytes": on_a_gpu(r0),
            "gpu_formula_bytes": gpu_formulas(U, L)[(r, p)],
            "all_gathers": len(ag),
            "reduce_scatters": len(rs),
            "all_gather_elements": sum(c[2] for c in ag),
            "reduce_scatter_elements": sum(c[2] for c in rs),
            "padded_psi": sharded // 4 * r0["world"],
            "unpadded_psi": sum(p["numel"] for v in r0["units"].values() for p in v["params"]),
            "final_grad_bytes_by_rank": [x["events"][-1]["mem"]["grad"] for x in ranks],
            "max_param_diff_vs_reference": max(x["max_param_diff_vs_reference"] for x in ranks),
            "order": [f"{k}:{u}" + (f":{b}" if b else "") for k, u, b in seq(r0)],
        }
        cfg["all_gather_over_psi"] = cfg["all_gather_elements"] / cfg["padded_psi"]
        cfg["reduce_scatter_over_psi"] = cfg["reduce_scatter_elements"] / cfg["padded_psi"]
        res["configs"][f"reshard={r},prefetch={p}"] = cfg
        assert same and mem_same, (r, p)
        assert cfg["peak_held_bytes"] == cfg["peak_formula_bytes"], (r, p, cfg["peak_held_bytes"], cfg["peak_formula_bytes"])
        assert cfg["gpu_bytes"] == cfg["gpu_formula_bytes"], (r, p, cfg["gpu_bytes"], cfg["gpu_formula_bytes"])
        if (r, p) in MORE:
            continue
        fig["units"] = {u: U[u] for u in ["root"] + [f"blocks.{i}" for i in range(L)]}
        fig["sharded"] = sharded
        fig["configs"][f"{r}-{p}"] = [
            [e["kind"], e["unit"], e.get("prefetch_by") or "", e["mem"]["unsharded"], e["mem"]["ag_buf"], e.get("sent") or 0]
            for e in r0["events"]
        ]

    # Embedding and head inside the root unit, or units of their own (shard_units.py).
    for units in ("root", "split"):
        d = load(f"trace-units-{units}-vocab2000.json")
        held = [[e["mem"]["unsharded"] + e["mem"]["ag_buf"] for e in x["events"]] for x in d["ranks"]]
        U = unit_bytes(d["ranks"][0])
        peak = 2 * U["root"] + U["blocks.0"] if units == "root" else U["root"] + 2 * U["head"]
        assert all(max(h) == peak for h in held), (units, max(held[0]), peak)
        # The buffer pool holds the big table's buffer and the block's next to it.
        big = U["root"] if units == "root" else U["head"]
        gpu = big + U["blocks.0"] + big + (U["blocks.0"] if units == "root" else U["root"])
        assert all(on_a_gpu(x) == gpu for x in d["ranks"]), (units, on_a_gpu(d["ranks"][0]), gpu)
        gathered = [c for c in collectives(d["ranks"][0]) if c[0] == "ag"]
        res.setdefault("units", {})[units] = {
            "peak_held_bytes": peak,
            "gpu_bytes": gpu,
            "all_gather_elements": sum(c[2] for c in gathered),
            "gathers": {u: sum(c[1] == u for c in gathered) for u in U},
            "max_param_diff_vs_reference": max(x["max_param_diff_vs_reference"] for x in d["ranks"]),
            "unit_bytes": U,
        }

    # Bytes: every collective in every trace against the per-call formula.
    resid = {"ag": set(), "rs": set(), "ar": set()}
    for name in sorted(p.name for p in RUNS.glob("trace-*.json")):
        d = load(name)
        tot = {}
        for rank in d["ranks"]:
            per = {}
            for kind, unit, numel, dtype, granks, payload, sent in collectives(rank):
                n = len(granks)
                resid[kind].add(sent - round(FACTOR[kind](n) * payload))
                dim = "shard" if kind in ("ag", "rs") else "replicate"
                key = f"{kind}:{dim}:{dtype}"
                a = per.setdefault(key, {"calls": 0, "payload": 0, "sent": 0, "group_size": n})
                a["calls"] += 1
                a["payload"] += payload
                a["sent"] += sent
            tot[rank["rank"]] = per
        res["byte_checks"][name] = tot
    res["sent_minus_formula_per_call"] = {k: sorted(v) for k, v in resid.items()}

    # Asynchronous all-gather overlap on CPU.
    for mode in ("sync", "explicit", "explicit_async"):
        rows = []
        for f in sorted(RUNS.glob(f"overlap-{mode}-seed*.json")):
            d = json.loads(f.read_text())
            for rank_rows in d["ranks"]:
                rows.extend(rank_rows)
        if not rows:
            continue
        for r in rows:
            r["ag_blocked_frac"] = (r["ag_call_s"] + r["ag_wait_s"]) / r["step_s"]
        agg = {}
        for k in ("step_s", "fwd_s", "ag_call_s", "ag_wait_s", "ag_blocked_frac"):
            xs = [r[k] for r in rows]
            agg[k] = {"mean": st.mean(xs), "stdev": st.stdev(xs), "min": min(xs), "max": max(xs), "n": len(xs)}
        # per launch (seed): machine load moves whole launches, so compare within a launch
        per = {}
        for f in sorted(RUNS.glob(f"overlap-{mode}-seed*.json")):
            d = json.loads(f.read_text())
            rr = [r for rank_rows in d["ranks"] for r in rank_rows]
            per[f"seed{d['seed']}"] = {
                k: st.mean((r["ag_call_s"] + r["ag_wait_s"]) / r["step_s"] if k == "ag_blocked_frac" else r[k] for r in rr)
                for k in ("step_s", "fwd_s", "ag_call_s", "ag_wait_s", "ag_blocked_frac")
            }
        agg["per_launch_mean"] = per
        res["overlap"][mode] = agg

    (HERE / "results.json").write_text(json.dumps(res, indent=1))
    FIG.parent.mkdir(parents=True, exist_ok=True)
    FIG.write_text(json.dumps(fig, separators=(",", ":")))
    for k, v in res["configs"].items():
        print(k, "peak", v["peak_held_bytes"], "formula", v["peak_formula_bytes"], "fwd", v["peak_held_forward_bytes"],
              "bwd", v["peak_held_backward_bytes"], "AG", v["all_gathers"], round(v["all_gather_over_psi"], 4),
              "RS", v["reduce_scatters"], round(v["reduce_scatter_over_psi"], 4))
        print("    set aside on a GPU", v["gpu_bytes"])
    for k, v in res["units"].items():
        print("units", k, {a: b for a, b in v.items() if a != "unit_bytes"})
    print("residual bytes per call", res["sent_minus_formula_per_call"])
    for k, v in res["overlap"].items():
        print(k, {kk: (round(vv["mean"], 3), round(vv["stdev"], 3)) for kk, vv in v.items() if kk != "per_launch_mean"})
        for seed, m in v["per_launch_mean"].items():
            print("   ", seed, {kk: round(vv, 3) for kk, vv in m.items()})
    print("figure data", FIG, FIG.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
