"""Compares the 4-process measurements (runs/*.json) with planner.py's
predictions for the same tiny model and meshes, and writes results.json.

Run: python compare.py
"""
import json
import os

from planner import PRECISIONS, act_per_token, derived, plan, PUBLISHED, implied_efficiency

HERE = os.path.dirname(os.path.abspath(__file__))
TINY = dict(name="tiny", L=4, h=256, n_heads=8, n_kv=4, d_qk=32, d_v=32, ffn=512, V=512)
CPU = dict(name="cpu", peak=1e12, capacity=1e12, nvl_bw=1e9, ib_bw=1e9, alpha_nvl=1e-5, alpha_ib=1e-5, gpus_per_node=4)


def load(name):
    with open(os.path.join(HERE, "runs", name)) as f:
        return json.load(f)


def rel(a, b):
    return (a - b) / b


def gloo_wire(comm):
    """Bytes gloo actually writes: ring amounts, except that its
    ReduceScatter sends as much as an AllReduce (2 (n-1)/n S; measured in
    ../../parallelism/collective_bytes.py)."""
    tot = 0.0
    for k, e in comm.items():
        if k.endswith("reduce_scatter"):
            tot += 2 * e["ring_sent_bytes"]
        else:
            tot += e["ring_sent_bytes"]
    return tot


def tp_fsdp():
    d = load("tp2_fsdp2.json")
    a = d["ranks"][0]["args"]
    cfg = dict(model=TINY, gpu=CPU, precision="fp32", world=4, tp=2, cp=1, pp=1, seq=a["seq"],
               global_batch=a["n_seq"], micro_batch=a["n_seq"] // 2 // a["micro"], zero=3, tp_style="dtensor")
    p = plan(cfg)
    st = p["memory_stages"][0]
    P = st["param_elems"]
    pred = dict(param_bytes=4 * P / 2, grad_bytes=4 * P / 2, opt_bytes=8 * P / 2,
                act_per_token_layer=act_per_token(derived(TINY), False, 2, PRECISIONS["fp32"], "dtensor", "none"),
                tp_sent=p["comm"]["tp"]["bytes"], dp_sent=p["comm"]["dp"]["bytes"])
    out = dict(predicted=pred, ranks=[])
    for r in d["ranks"]:
        steps = r["steps"][1:]
        comm = steps[0]["comm"]
        s1, s2 = str(a["seq"]), str(2 * a["seq"])
        tok = a["act_mb"] * a["seq"]
        per_layer = [(y - x) / tok for x, y in zip(r["act_layer_bytes"][s1], r["act_layer_bytes"][s2])]
        meas = dict(
            param_bytes=r["param_bytes"], grad_bytes=steps[0]["grad_bytes"], opt_bytes=r["opt_bytes"],
            act_per_token_layer=per_layer,
            tp_sent=sum(e["ring_sent_bytes"] for k, e in comm.items() if k.startswith("tp:") and not k.endswith("all_reduce")),
            tp_scalar_allreduce=sum(e["ring_sent_bytes"] for k, e in comm.items() if k == "tp:all_reduce"),
            dp_sent=sum(e["ring_sent_bytes"] for k, e in comm.items() if k.startswith("dp:")),
            counts={k: e["count"] for k, e in comm.items()},
            wchar=[s["wchar"] for s in steps], gloo_prediction=gloo_wire(comm),
            losses=r["losses"],
        )
        out["ranks"].append(meas)
    m0 = out["ranks"][0]
    out["agreement"] = dict(
        param=rel(m0["param_bytes"], pred["param_bytes"]), grad=rel(m0["grad_bytes"], pred["grad_bytes"]),
        opt=rel(m0["opt_bytes"], pred["opt_bytes"]),
        act_layer0=rel(m0["act_per_token_layer"][0], pred["act_per_token_layer"]),
        act_layers_rest=[rel(x, pred["act_per_token_layer"]) for x in m0["act_per_token_layer"][1:]],
        tp_sent=rel(m0["tp_sent"], pred["tp_sent"]), dp_sent=rel(m0["dp_sent"], pred["dp_sent"]),
        wchar_vs_gloo=rel(m0["wchar"][0], m0["gloo_prediction"]),
        loss_max_abs_diff=max(abs(x - y) for r in d["ranks"] for x, y in zip(r["losses"], d["reference_losses"])),
    )
    out["reference_losses"] = d["reference_losses"]
    out["groups"] = {str(r["rank"]): r["groups"] for r in d["ranks"]}
    return out


def pp_dp():
    d = load("pp2_dp2.json")
    a = d["ranks"][0]["args"]
    cfg = dict(model=TINY, gpu=CPU, precision="fp32", world=4, tp=1, cp=1, pp=2, seq=a["seq"],
               global_batch=a["n_seq"], micro_batch=a["n_seq"] // 2 // a["micro"], zero=3, schedule="1f1b")
    p = plan(cfg)
    out = dict(ranks=[], predicted=dict(inflight=[s["inflight"] for s in p["memory_stages"]],
                                        unsharded_weights=[4 * s["param_elems"] for s in p["memory_stages"]],
                                        pp_sent=p["comm"]["pp"]["bytes"], dp_sent=p["comm"]["dp"]["bytes"],
                                        microbatches=p["microbatches"]))
    for r in d["ranks"]:
        steps = r["steps"][1:]
        comm = steps[0]["comm"]
        out["ranks"].append(dict(
            pp_rank=r["pp_rank"], param_bytes=r["param_bytes"], opt_bytes=r["opt_bytes"],
            grad_bytes=steps[0]["grad_bytes"], unsharded_param_peak=r["unsharded_param_peak"],
            act_peak=[s["act_peak"] for s in steps], one_microbatch_act=r["one_microbatch_act"],
            inflight_measured=[s["act_peak"] / r["one_microbatch_act"] for s in steps],
            pp_sent=sum(e["ring_sent_bytes"] for k, e in comm.items() if k.startswith("pp:")),
            dp_sent=sum(e["ring_sent_bytes"] for k, e in comm.items() if k.startswith("dp:")),
            counts={k: e["count"] for k, e in comm.items()},
            wchar=[s["wchar"] for s in steps], gloo_prediction=gloo_wire(comm), losses=r["losses"]))
    out["loss_max_abs_diff"] = max(abs(x - y) for r in d["ranks"] for x, y in zip(r["losses"], d["reference_losses"]))
    out["reference_losses"] = d["reference_losses"]
    return out


def published():
    res = {}
    targets = {"llama3-405b-8k": 0.43, "llama3-405b-16k": 0.41, "llama3-405b-128k": 0.38}
    for n, cfg in PUBLISHED.items():
        p = plan(cfg)
        mem = p["memory"]
        res[n] = dict(
            memory_gb={k: round(mem[k] / 1e9, 2) for k in ("weights", "grads", "optimizer", "activations", "total")},
            memory_stage=p["memory_stage"], inflight=mem["inflight"], microbatches=p["microbatches"],
            comm={ax: dict(link=e["link"], gb=round(e["bytes"] / 1e9, 2), ms=round(e["time"] * 1e3, 1),
                           exposed_ms=round(e["exposed"] * 1e3, 1)) for ax, e in p["comm"].items()},
            compute_s=round(p["time"]["compute"], 3), bubble_frac=round(p["time"]["bubble_frac"], 4),
            step_s=round(p["time"]["step"], 3), mfu=round(p["mfu"], 4),
            model_tflops_per_gpu=round(p["tokens_per_s"] / cfg["world"] * p["flops_per_token"] / 1e12, 1),
            ep_comm_to_compute=p["ep_comm_to_compute"],
        )
        if n in targets:
            res[n]["reported_mfu"] = targets[n]
            res[n]["implied_efficiency"] = round(implied_efficiency(cfg, targets[n]), 3)
            res[n]["mfu_by_v"] = {v: round(plan(dict(cfg, v=v))["mfu"], 4) for v in (1, 2, 4, 8)}
            res[n]["no_recompute_total_gb"] = round(plan(dict(cfg, recompute="none"))["memory"]["total"] / 1e9, 1)
            full = plan(dict(cfg, recompute="full"))
            res[n]["full_recompute"] = dict(total_gb=round(full["memory"]["total"] / 1e9, 1), mfu=round(full["mfu"], 4),
                                            hfu=round(full["hfu"], 4))
    # DeepSeek-V3: 180K H800 GPU hours per trillion tokens (Section 1)
    ds = PUBLISHED["deepseek-v3"]
    tok_gpu = 1e12 / (180e3 * 3600)
    p = plan(ds)
    res["deepseek-v3"]["reported_tokens_per_gpu_s"] = round(tok_gpu, 1)
    res["deepseek-v3"]["reported_model_tflops_per_gpu"] = round(tok_gpu * p["flops_per_token"] / 1e12, 1)
    res["deepseek-v3"]["flops_per_token"] = p["flops_per_token"]
    res["deepseek-v3"]["no_recompute_total_gb"] = round(plan(dict(ds, recompute="none"))["memory"]["total"] / 1e9, 1)
    res["deepseek-v3"]["bf16_total_gb"] = round(plan(dict(ds, precision="bf16"))["memory"]["total"] / 1e9, 1)
    res["deepseek-v3"]["no_node_limit_ep_network_gb"] = None
    lo, hi = 0.02, 1.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if plan(dict(ds, efficiency=mid))["tokens_per_s"] / ds["world"] < tok_gpu:
            lo = mid
        else:
            hi = mid
    res["deepseek-v3"]["implied_efficiency"] = round(mid, 3)
    res["deepseek-v3"]["ep_comm_to_compute_at_implied"] = plan(dict(ds, efficiency=mid))["ep_comm_to_compute"]
    # node-limited routing: network copies per token with and without the limit
    from planner import MODELS
    mm = dict(MODELS["deepseek-v3"])
    mm["moe"] = dict(mm["moe"], node_limit=0)
    q = plan(dict(ds, model=mm))
    res["deepseek-v3"]["ep_network_gb_with_limit"] = round(p["comm"]["ep"]["network_bytes"] / 1e9, 1)
    res["deepseek-v3"]["ep_network_gb_without_limit"] = round(q["comm"]["ep"]["network_bytes"] / 1e9, 1)
    del res["deepseek-v3"]["no_node_limit_ep_network_gb"]
    return res


def main():
    res = dict(tp2_fsdp2=tp_fsdp(), pp2_dp2=pp_dp(), published=published())
    with open(os.path.join(HERE, "runs", "mesh-layout.json")) as f:
        res["mesh_layout"] = json.load(f)
    with open(os.path.join(HERE, "results.json"), "w") as f:
        json.dump(res, f, indent=1)
    print(json.dumps(dict(tp=res["tp2_fsdp2"]["agreement"], pp=res["pp2_dp2"]["predicted"],
                          pp_meas=[{k: r[k] for k in ("pp_rank", "pp_sent", "dp_sent", "inflight_measured", "unsharded_param_peak", "grad_bytes", "param_bytes")} for r in res["pp2_dp2"]["ranks"]],
                          pp_loss=res["pp2_dp2"]["loss_max_abs_diff"]), indent=1))


if __name__ == "__main__":
    main()
