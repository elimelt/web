"""Every modelled number in the note's text and tables: other divisions of
Llama 3 405B's 16,384 GPUs, the other rank order, slower adapters, and
DeepSeek-V3 with other choices. Writes divisions.json.

Run: python divisions.py
"""
import json
import os

import planner as P

HERE = os.path.dirname(os.path.abspath(__file__))
LONG = P.PUBLISHED["llama3-405b-128k"]
H100 = P.GPUS["h100"]
NO_PIPE = dict(pp=1, zero=3, v=1, stage_layers=None)


def row(cfg, **ch):
    c = dict(cfg, **ch)
    if c["pp"] != 16:
        c["stage_layers"] = None
    r = P.plan(c)
    t = r["time"]
    s = lambda x: round(x, 2)  # noqa: E731
    return dict(
        t=c["tp"], c=c["cp"], p=c["pp"], copies=r["dp"], team=c["tp"] * c["cp"], teams=c["pp"] * r["dp"], sequences=c["global_batch"],
        microbatches=r["microbatches"], memory_gb=round(r["memory"]["total"] / 1e9, 1), share_of_peak=round(r["mfu"], 3),
        compute_s=s(t["compute"]), idle_s=s(t["bubble"]), idle_over_compute=round(t["bubble_frac"], 3), step_s=s(t["step"]),
        traffic_gb={k: round(e["bytes"] / 1e9, 1) for k, e in r["comm"].items()},
        traffic_s={k: s(e["time"]) for k, e in r["comm"].items()}, waited_s={k: s(e["exposed"]) for k, e in r["comm"].items()})


def swapped():
    """Context parallelism on the inner ranks and tensor parallelism outside it."""
    r = P.plan(LONG)
    t = r["time"]["step"]
    out = {}
    for axis, dims in (("tp", [(16, 8)]), ("cp", [(1, 16)])):
        e = r["comm"][axis]
        _, _, bw, lat = P.ring_cost(H100, "ag", dims)
        new = e["bytes"] / bw + e["ops"] * lat
        out[axis + "_s"] = round(new, 2)
        t += new - e["time"]
    return dict(out, step_s=round(t, 1), share_of_peak=round(r["mfu"] * r["time"]["step"] / t, 3))


def attention_rate(k, at):
    """Share of peak if attention computed at `at` of peak and matrix products still at 0.55."""
    r = P.plan(P.PUBLISHED[k])
    t, a = r["time"], r["flops_attention_share"]
    longer = t["compute"] * (1 + t["bubble_frac"]) * a * (0.55 / at - 1)
    return round(r["mfu"] * t["step"] / (t["step"] + longer), 3)


def main():
    out = dict(published={k: row(c) for k, c in P.PUBLISHED.items()})
    out["long"] = [row(LONG, tp=t, cp=c, pp=p) for t, c, p in
                   [(8, 1, 16), (8, 16, 16), (8, 32, 16), (8, 16, 32), (8, 16, 8), (8, 16, 4), (4, 32, 16), (16, 8, 16), (16, 16, 8), (1, 128, 16)]]
    out["long_filled_with_whole_sequences"] = row(LONG, cp=1, global_batch=128 * 16)
    out["swapped"] = swapped()
    out["no_pipeline"] = {"all copies": row(LONG, **NO_PIPE), "groups of 64": row(LONG, **NO_PIPE, shard=64)}
    out["slower_adapters"] = {
        str(f): dict(llama=row(LONG, gpu=dict(H100, ib_bw=f * 50e9))["share_of_peak"],
                     no_pipeline=row(LONG, **NO_PIPE, shard=64, gpu=dict(H100, ib_bw=f * 50e9))["share_of_peak"]) for f in (1, 0.7, 0.5)}
    out["by_chunks_per_stage"] = {k: {v: row(P.PUBLISHED[k], v=v)["share_of_peak"] for v in (1, 2, 4, 8)} for k in P.PUBLISHED if k.startswith("llama")}
    out["achieved_that_reproduces"] = {k: round(P.implied_efficiency(P.PUBLISHED[k], x), 3)
                                       for k, x in (("llama3-405b-8k", 0.43), ("llama3-405b-16k", 0.41), ("llama3-405b-128k", 0.38))}
    llama = [k for k in P.PUBLISHED if k.startswith("llama")]
    out["attention_share_of_flops"] = {k: round(P.plan(P.PUBLISHED[k])["flops_attention_share"], 3) for k in llama}
    out["if_attention_reached"] = {at: {k: attention_rate(k, at) for k in llama} for at in (0.55, 0.5, 0.48, 0.45)}
    out["everything_saved_gb"] = {k: row(P.PUBLISHED[k], recompute="none")["memory_gb"] for k in P.PUBLISHED}
    ds = P.PUBLISHED["deepseek-v3"]
    full = P.plan(ds)
    slow = dict(P.PRECISIONS["fp8-dsv3"], fp8=False)
    far = dict(P.MODELS["deepseek-v3"])
    far["moe"] = dict(far["moe"], node_limit=0)
    tok = 1e12 / (180e3 * 3600)
    out["deepseek"] = dict(
        reported_tokens_per_gpu_s=round(tok), flops_per_token=full["flops_per_token"],
        reported_share_of_peak=round(tok * full["flops_per_token"] / 989e12, 3),
        ep_messages_over_compute_per_layer=round(full["ep_comm_to_compute"], 2),
        ep_network_gb=round(full["comm"]["ep"]["network_bytes"] / 1e9), ep_network_gb_without_node_limit=round(P.plan(dict(ds, model=far))["comm"]["ep"]["network_bytes"] / 1e9),
        tensor_8_waiting_over_compute={e: round((lambda r: r["comm"]["tp"]["time"] / r["time"]["compute"])(P.plan(dict(ds, tp=8, ep=8, efficiency=e))), 2) for e in (0.55, 0.275)},
        at_half_the_rate=row(ds, efficiency=0.275)["share_of_peak"],
        fp8_no_faster=row(ds, precision=slow)["share_of_peak"],
        experts_on_8=row(ds, ep=8), tensor_8_experts_8=row(ds, tp=8, ep=8), not_overlapped=row(ds, overlap_ep=False))
    with open(os.path.join(HERE, "divisions.json"), "w") as f:
        json.dump(out, f, indent=1)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
