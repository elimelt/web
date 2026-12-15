"""Reads raw/run-*.json and raw/check-*.json and writes results.json (every
number quoted in the note) and timelines.json (the figure's data: one
recorded step per schedule, the median-step-time repeat).

  python3 content/ml/training-systems/distributed/pipeline-schedules/analyze.py
"""

import json
import pathlib
import statistics as st
from collections import defaultdict

from pp_sim import closed_idle_fraction, peak_inflight, simulate, unit_cost

D = pathlib.Path(__file__).resolve().parent
RAW = D / "raw"
P = 4
NAMES = {
    "gpipe": "GPipe", "1f1b": "1F1B", "zb1p": "ZB-H1 (ZB1P)", "interleaved": "Interleaved 1F1B",
    "loopedbfs": "Looped BFS", "interleavedzb": "Interleaved ZB", "zbv": "ZB-V", "dualpipev": "DualPipeV",
}
ORDER = list(NAMES)
ACT_BYTES = 4 * 64 * 256 * 4  # one microbatch's boundary tensor, float32


def rnd(x, d=4):
    return round(x, d)


def repeat_metrics(run_by_rank, v):
    evs = {r: run_by_rank[r]["events"] for r in range(P)}
    t0 = min(e[3] for r in range(P) for e in evs[r])
    t1 = max(e[4] for r in range(P) for e in evs[r])
    span = t1 - t0
    busy = {r: sum(e[4] - e[3] for e in evs[r]) for r in range(P)}
    idle = {r: 1 - busy[r] / span for r in range(P)}
    waits = {r: sum(min(b, t1) - max(a, t0) for a, b in run_by_rank[r]["waits"] if b > t0 and a < t1) for r in range(P)}
    peak = {r: peak_inflight([(s, k, mb, a, b) for k, s, mb, a, b in evs[r]]) / v for r in range(P)}
    peak_bytes = {r: max(b for _, b in run_by_rank[r]["mem"]) for r in range(P)}
    step = max(run_by_rank[r]["t_end"] for r in range(P)) - min(run_by_rank[r]["t_start"] for r in range(P))
    return {
        "span_ms": span, "step_ms": step, "idle": idle, "idle_mean": sum(idle.values()) / P,
        "wait_ms": waits, "peak": peak, "peak_bytes": peak_bytes,
        "sent": {r: run_by_rank[r]["send_bytes"] for r in range(P)},
        "order": {r: [f"{s}{k}{mb}" for k, s, mb, _, _ in evs[r]] for r in range(P)},
    }


def expected_sent(stage_to_rank, n_stages, m):
    """Bytes each rank posts in isend: one activation forward and one gradient
    backward per microbatch for every stage boundary that crosses ranks."""
    out = defaultdict(int)
    for s in range(n_stages - 1):
        a, b = stage_to_rank[s], stage_to_rank[s + 1]
        if a != b:
            out[a] += m * ACT_BYTES  # activation s -> s + 1
            out[b] += m * ACT_BYTES  # gradient s + 1 -> s
    return {r: out[r] for r in range(P)}


def analyze_run(path):
    d = json.loads(path.read_text())
    v = d["v"]
    n_stages = P * v
    s2r = {int(s): r for s, r in d["stage_to_rank"].items()}
    actions = {int(r): a for r, a in d["actions"].items()}
    reported = None
    if d["schedule"] == "1f1b":
        # Schedule1F1B._get_pipeline_order in torch 2.15 numbers the last
        # rank's forwards from 1 (it emits F1 ... F8; the runtime executes
        # F0 ... F7). The runtime's order is the reported list with those
        # forward indices shifted down by one; that corrected list is what is
        # replayed and compared.
        reported = actions
        actions = dict(actions)
        last = P - 1
        actions[last] = [f"{a[:-len(a.split('F')[1])]}{int(a.split('F')[1]) - 1}" if "F" in a else a for a in actions[last]]
        d["actions"] = {str(r): a for r, a in actions.items()}
        d["actions_reported"] = {str(r): a for r, a in reported.items()}
    reps = [repeat_metrics([d["runs"][r][k] for r in range(P)], v) for k in range(len(d["runs"][0]))]
    order_ok = all(rep["order"][r] == actions[r] for rep in reps for r in range(P))
    steps = [r["step_ms"] for r in reps]
    med = sorted(range(len(reps)), key=lambda k: steps[k])[len(reps) // 2]
    # Mean measured cost per (rank, kind, stage), for a zero-communication replay.
    durs = defaultdict(list)
    for k in range(len(reps)):
        for r in range(P):
            for kind, s, mb, a, b in d["runs"][r][k]["events"]:
                durs[(r, kind, s)].append(b - a)
    mean_cost = {key: st.mean(x) for key, x in durs.items()}
    sim_meas = simulate(actions, n_stages, lambda r, k, s: mean_cost[(r, k, s)])
    sim_unit = simulate(actions, n_stages, unit_cost())
    rank_cost = {k: st.mean([sum(st.mean(durs[(r, k, s)]) for s in [s for s in range(n_stages) if s2r[s] == r and (r, k, s) in durs]) for r in range(P) if any((r, k, s) in durs for s in range(n_stages))]) for k in "FIWB" if any(key[1] == k for key in durs)}
    # Time from each rank's last gradient-producing action (B or W) to the end
    # of the step's last action: the window in which that rank's
    # data-parallel gradient reduction could overlap the pipeline.
    slack = [st.median(max(e[4] for rr in range(P) for e in d["runs"][rr][k]["events"])
                       - max(e[4] for e in d["runs"][r][k]["events"] if e[0] in "BW")
                       for k in range(len(reps))) for r in range(P)]
    exp_sent = expected_sent(s2r, n_stages, d["m"])
    sent_ok = all(rep["sent"][r] == exp_sent[r] for rep in reps for r in range(P))
    return d, {
        "schedule": d["schedule"], "p": P, "m": d["m"], "v": v, "placement": d["placement"],
        "layout": d["layout"], "head": d["head"],
        "step_ms": {"median": rnd(st.median(steps), 1), "min": rnd(min(steps), 1), "max": rnd(max(steps), 1)},
        "span_ms_median": rnd(st.median(r["span_ms"] for r in reps), 1),
        "idle_mean": {"median": rnd(st.median(r["idle_mean"] for r in reps)), "min": rnd(min(r["idle_mean"] for r in reps)), "max": rnd(max(r["idle_mean"] for r in reps))},
        "wait_ms_mean": rnd(st.mean(st.mean(r["wait_ms"].values()) for r in reps), 1),
        "peak_inflight": [reps[med]["peak"][r] for r in range(P)],
        "peak_inflight_all_repeats_equal": all(rep["peak"] == reps[0]["peak"] for rep in reps),
        "peak_bytes": [max(rep["peak_bytes"][r] for rep in reps) for r in range(P)],
        "sent_bytes": [reps[0]["sent"][r] for r in range(P)],
        "sent_bytes_expected": [exp_sent[r] for r in range(P)],
        "sent_matches_formula": sent_ok,
        "order_matches_schedule": order_ok,
        "reported_list_differs": None if reported is None else {r: [a for a, b in zip(reported[r], actions[r]) if a != b] for r in range(P) if reported[r] != actions[r]},
        "rank_cost_ms": {k: rnd(x, 2) for k, x in rank_cost.items()},
        "busy_ms_per_rank_median": [rnd(st.median(sum(e[4] - e[3] for e in d["runs"][r][k]["events"]) for k in range(len(reps))), 1) for r in range(P)],
        "grad_ready_slack_ms": [rnd(x, 1) for x in slack],
        "representative_repeat": med,
        "representative": {
            "span_ms": rnd(reps[med]["span_ms"], 3),
            "idle": [rnd(reps[med]["idle"][r], 6) for r in range(P)],
            "idle_mean": rnd(reps[med]["idle_mean"], 6),
            "peak": [reps[med]["peak"][r] for r in range(P)],
        },
        "sim_measured_costs": {"span_ms": rnd(sim_meas["makespan"], 1), "idle_mean": rnd(st.mean(sim_meas["idle_frac"].values()))},
        "sim_unit": {"makespan": sim_unit["makespan"], "idle": [rnd(sim_unit["idle_frac"][r], 6) for r in range(P)],
                     "idle_mean": rnd(st.mean(sim_unit["idle_frac"].values()), 6),
                     "peak": [sim_unit["peak"][r] / v for r in range(P)]},
        "closed_idle_unit": None if closed_idle_fraction(d["schedule"], P, d["m"], v) is None else rnd(closed_idle_fraction(d["schedule"], P, d["m"], v), 6),
    }


def saved_bytes_profile(d):
    """Mean change in saved-for-backward bytes on each action kind, rank 1, median repeat."""
    out = defaultdict(list)
    for k in range(len(d["runs"][1])):
        run = d["runs"][1][k]
        prev = 0
        for (kind, s, mb, a, b), (_, by) in zip(run["events"], run["mem"]):
            out[kind].append(by - prev)
            prev = by
    return {k: st.mean(x) for k, x in out.items()}


def main():
    results = {"env": {}, "runs": {}, "checks": {}, "activation": {}}
    figure = {"schedules": []}
    for path in sorted(RAW.glob("run-*.json")):
        d, res = analyze_run(path)
        key = path.stem[4:]
        results["runs"][key] = res
        results["env"] = {"torch": d["torch"], "h": d["h"], "microbatch": d["microbatch"]}
        if key.endswith("-m8") and d["schedule"] in NAMES:
            rep = res["representative_repeat"]
            lanes = []
            for r in range(P):
                run = d["runs"][r][rep]
                evs = run["events"]
                t0 = min(e[3] for rr in range(P) for e in d["runs"][rr][rep]["events"])
                lanes.append({
                    "ev": [[k, s, mb, round(a - t0, 2), round(b - t0, 2)] for k, s, mb, a, b in evs],
                    "waits": [[round(a - t0, 2), round(b - t0, 2)] for a, b in run["waits"] if b - a >= 0.5],
                })
            # The figure recomputes these from the rounded lanes; so does this.
            fspan = max(e[4] for ln in lanes for e in ln["ev"]) - min(e[3] for ln in lanes for e in ln["ev"])
            fidle = [1 - sum(e[4] - e[3] for e in ln["ev"]) / fspan for ln in lanes]
            res["figure"] = {
                "span_ms": round(fspan, 6),
                "idle": [round(x, 6) for x in fidle],
                "idle_mean": round(sum(fidle) / P, 6),
                "peak": [peak_inflight([(s, k, mb, a, b) for k, s, mb, a, b in ln["ev"]]) / d["v"] for ln in lanes],
            }
            figure["schedules"].append({
                "id": d["schedule"], "name": NAMES[d["schedule"]], "p": P, "m": d["m"], "v": d["v"],
                "placement": d["placement"],
                "actions": [d["actions"][str(r)] for r in range(P)],
                **({"actionsReported": [d["actions_reported"][str(r)] for r in range(P)]} if "actions_reported" in d else {}),
                "lanes": lanes,
                "closedIdle": res["closed_idle_unit"],
            })
    figure["schedules"].sort(key=lambda s: ORDER.index(s["id"]))
    # Activation bytes of one microbatch through one block: GPipe rank 0 holds all m.
    g = results["runs"]["gpipe-m8"]
    per_block_mb = g["peak_bytes"][0] / (8 * 4)
    results["activation"]["bytes_per_block_per_microbatch"] = per_block_mb
    for key, res in results["runs"].items():
        blocks = 16 // (P * res["v"]) * res["v"] if not res["head"] and (not res["layout"] or len(set(res["layout"])) == 1) else None
        if blocks:
            res["peak_bytes_in_microbatches"] = [rnd(b / (per_block_mb * blocks), 3) for b in res["peak_bytes"]]
    d_zb = json.loads((RAW / "run-zb1p-m8.json").read_text())
    d_1f = json.loads((RAW / "run-1f1b-m8.json").read_text())
    results["activation"]["delta_bytes_rank1_zb1p"] = {k: rnd(x, 0) for k, x in saved_bytes_profile(d_zb).items()}
    results["activation"]["delta_bytes_rank1_1f1b"] = {k: rnd(x, 0) for k, x in saved_bytes_profile(d_1f).items()}
    for path in sorted(RAW.glob("check-*.json")):
        c = json.loads(path.read_text())
        results["checks"][path.stem[6:]] = {
            "max_abs_grad_diff_vs_microbatched_reference": max(r["max_abs_grad_diff"] for r in c),
            "max_abs_grad_diff_vs_whole_batch_reference": max(r["max_abs_grad_diff_fullbatch"] for r in c),
            "max_abs_grad": max(r["max_abs_grad"] for r in c),
            "loss": [r["loss"] for r in c if "loss" in r][0],
            "ref_loss": [r["ref_loss"] for r in c if "ref_loss" in r][0],
        }
    split = RAW / "split-cost.json"
    if split.exists():
        results["split_cost"] = json.loads(split.read_text())
    (D / "results.json").write_text(json.dumps(results, indent=1, sort_keys=True) + "\n")
    (D / "timelines.json").write_text(json.dumps(figure, separators=(",", ":")) + "\n")
    for key in sorted(results["runs"], key=lambda k: (k.split("-")[1:], ORDER.index(k.split("-")[0]))):
        r = results["runs"][key]
        print(f"{key:18s} step {r['step_ms']['median']:7.1f} [{r['step_ms']['min']:.1f},{r['step_ms']['max']:.1f}]"
              f" idle {r['idle_mean']['median']:.3f} [{r['idle_mean']['min']:.3f},{r['idle_mean']['max']:.3f}]"
              f" unit {r['sim_unit']['idle_mean']:.3f} closed {r['closed_idle_unit']}"
              f" simmeas {r['sim_measured_costs']['span_ms']} peak {r['peak_inflight']} unitpeak {r['sim_unit']['peak']}"
              f" bytes {r.get('peak_bytes_in_microbatches')} order {r['order_matches_schedule']} sent {r['sent_matches_formula']} cost {r['rank_cost_ms']}")
    print(json.dumps(results["checks"], indent=0)[:2000])
    print(results["activation"])


if __name__ == "__main__":
    main()
