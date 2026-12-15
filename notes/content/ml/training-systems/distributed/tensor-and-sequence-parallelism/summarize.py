"""Collects raw/*.json into results.json and checks the byte counts against the closed forms."""

import glob
import json
import os

D = os.path.dirname(os.path.abspath(__file__))
R = os.path.join(D, "raw")
load = lambda f: json.load(open(os.path.join(R, f)))  # noqa: E731

out = {"correctness": {}, "bytes": {}, "saved_activation_bytes": {}, "dtensor": {}, "gloo_reduce_scatter_factor": {}}
for f in sorted(glob.glob(os.path.join(R, "tp-*.json"))):
    d = json.load(open(f))
    key = os.path.basename(f)[3:-5]
    out["correctness"][key] = {m: {"loss": r["max_abs_err_loss"], "grad": r["max_abs_err_grad"]} for m, r in d["modes"].items()}

for t in (2, 4):
    d = load(f"tp-t{t}-kv4-seed0.json")
    c = d["cfg"]
    S = c["s"] * c["b"] * c["h"] * 8  # bytes of one [s, b, h] float64 activation
    unit = (t - 1) / t * S
    block = lambda cs: sum(x["ring"] for x in cs if x["label"].split(".")[0] in ("attn", "mlp"))  # noqa: E731
    row = {"S_bytes": S}
    for m, r in d["modes"].items():
        cs = r["collectives"]
        row[m] = {
            "count": len(cs),
            "count_fwd": sum(x["phase"] == "fwd" for x in cs),
            "count_bwd": sum(x["phase"] == "bwd" for x in cs),
            "block_ring_bytes": block(cs),
            "block_units": block(cs) / unit,
            "total_ring_bytes": sum(x["ring"] for x in cs),
            "total_gloo_bytes": sum(x["wchar"] for x in cs),
            "sequence": [f"{x['phase']}:{x['op']}:{x['label']}" for x in cs],
        }
    # closed forms for the attention + MLP block, forward + backward
    assert abs(row["tp"]["block_units"] - 8) < 1e-9, row["tp"]["block_units"]
    assert abs(row["sp"]["block_units"] - 10) < 1e-9
    assert abs(row["sp_save_gathered"]["block_units"] - 8) < 1e-9
    out["bytes"][f"t{t}"] = row
    out["saved_activation_bytes"][f"t{t}"] = {"reference": d["ref_saved_by_region"], **{m: r["saved_by_region_rank0"] for m, r in d["modes"].items()}}
    # gloo: bytes written per collective relative to the ring formula
    fac = {}
    for x in d["modes"]["sp"]["collectives"]:
        if x["numel"] == c["s"] * c["b"] * c["h"] or x["numel"] * t == c["s"] * c["b"] * c["h"]:
            fac.setdefault(x["op"], round(x["wchar"] / x["ring"], 3))
    for x in d["modes"]["tp"]["collectives"]:
        if x["numel"] == c["s"] * c["b"] * c["h"]:
            fac.setdefault(x["op"], round(x["wchar"] / x["ring"], 3))
    out["gloo_reduce_scatter_factor"][f"t{t}"] = fac
    dt = load(f"dtensor-t{t}.json")
    out["dtensor"][f"t{t}"] = {
        m: {
            "loss_err": r["loss_err"], "grad_err": r["grad_err"],
            "counts_fwd": r["comm_counts_fwd"], "counts_fwd_bwd": r["comm_counts_fwd_bwd"],
            "gloo_bytes": r["gloo_bytes_fwd"] + r["gloo_bytes_bwd"],
            "embedding_grad": r["grad_placements"]["tok_embeddings.weight"],
            "layernorm_grad": r["grad_placements"]["attention_norm.weight"]["grad"],
        }
        for m, r in dt["modes"].items()
    }
out["kv_replication_t4_kv2"] = {m: r["max_abs_err_grad"] for m, r in load("tp-t4-kv2-seed0.json")["modes"].items()}
out["kv_replication_t4_kv2_extra"] = [x for x in load("tp-t4-kv2-seed0.json")["modes"]["tp"]["collectives"] if x["label"] == "kv_replica_grads"]
out["rng"] = load("rng-t4.json")
out["ratio"] = load("ratio.json")
json.dump(out, open(os.path.join(D, "results.json"), "w"), indent=1)
worst = max(v["grad"] for k, m in out["correctness"].items() if "float32" not in k for v in m.values())
worst32 = max(v["grad"] for k, m in out["correctness"].items() if "float32" in k for v in m.values())
print("max grad error float64:", worst, "float32:", worst32)
for t in ("t2", "t4"):
    b = out["bytes"][t]
    print(t, {m: (b[m]["count_fwd"], b[m]["count_bwd"], b[m]["block_units"], b[m]["total_ring_bytes"], b[m]["total_gloo_bytes"]) for m in ("tp", "sp", "sp_save_gathered")})
    print("  gloo/ring", out["gloo_reduce_scatter_factor"][t])
    print("  saved", out["saved_activation_bytes"][t])
    print("  dtensor", {m: (v["counts_fwd"], v["counts_fwd_bwd"], v["gloo_bytes"], v["embedding_grad"]["grad_local_shape"]) for m, v in out["dtensor"][t].items()})
