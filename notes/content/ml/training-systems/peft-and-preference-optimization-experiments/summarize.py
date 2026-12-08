"""Summarize results.json from lora_mlp.py.

Writes the figure's data file (lora-rank.json: accuracies per seed, trainable
counts and the full fine-tune's singular values, rounded) and a reference file
(figure-check.json: energy fractions and means computed here in float64), and
prints the numbers the note quotes.

Usage: python -I summarize.py results.json lora-rank.json figure-check.json
"""
import json, sys
import numpy as np

res = json.load(open(sys.argv[1]))
ranks = res["config"]["ranks"]
seeds = res["seeds"]


def acc(key):
    return [s["runs"][key]["test_acc"] for s in seeds]


def sig(x, n=4):
    return float(f"{x:.{n}g}")


fig = {
    "ranks": ranks,
    "layers": [{"name": "Layer 1", "shape": [784, 256]}, {"name": "Layer 2", "shape": [256, 256]}],
    "params": {"head": seeds[0]["runs"]["head"]["trainable"],
               "lora": [seeds[0]["runs"][f"lora{r}"]["trainable"] for r in ranks],
               "full": seeds[0]["runs"]["full"]["trainable"]},
    "acc": {"head": acc("head"), "full": acc("full"),
            "lora": [acc(f"lora{r}") for r in ranks],
            "trunc": [[s["trunc_acc"][str(r)] for s in seeds] for r in ranks]},
    "sv": [[[sig(v) for v in s["sv_W1"]] for s in seeds], [[sig(v) for v in s["sv_W2"]] for s in seeds]],
}
json.dump(fig, open(sys.argv[2], "w"), separators=(",", ":"))


def energy(sv, r):
    sv = np.asarray(sv, dtype=np.float64)
    return float((sv[:r] ** 2).sum() / (sv ** 2).sum())


def st(xs):
    xs = np.asarray(xs)
    return {"mean": float(xs.mean()), "min": float(xs.min()), "max": float(xs.max()), "sd": float(xs.std(ddof=1))}


check = {"energy": {}, "acc": {}, "params": fig["params"]}
for li, key in enumerate(["sv_W1", "sv_W2"]):
    for r in ranks + [64]:
        # from the rounded values the figure ships, and from the raw values
        check["energy"][f"L{li+1}_r{r}"] = {
            "raw": st([energy(s[key], r) for s in seeds]),
            "rounded": st([energy(v, r) for v in fig["sv"][li]]),
        }
check["acc"]["head"] = st(acc("head"))
check["acc"]["full"] = st(acc("full"))
for r in ranks:
    check["acc"][f"lora{r}"] = st(acc(f"lora{r}"))
    check["acc"][f"trunc{r}"] = st([s["trunc_acc"][str(r)] for s in seeds])
for r in ["0", "64", "128"]:
    check["acc"][f"trunc{r}"] = st([s["trunc_acc"][r] for s in seeds])
for r in ["0"] + [str(r) for r in ranks] + ["64", "128"]:
    # same truncation with a new head trained on the truncated features (not shown in the figure)
    check["acc"][f"trunc_refit{r}"] = st([s["trunc_refit_acc"][r] for s in seeds])
check["task_a_test_acc"] = st([s["task_a_test_acc"] for s in seeds])
check["subspace_sim"] = {f"lora{r}": [st([s["runs"][f"lora{r}"]["subspace_sim_vs_full"][i] for s in seeds]) for i in (0, 1)] for r in ranks}
check["dW_rel"] = {
    "full": [st([s["full_dW_fro"][i] / s["W0_fro"][i] for s in seeds]) for i in (0, 1)],
    **{f"lora{r}": [st([s["runs"][f"lora{r}"]["dW_fro"][i] / s["W0_fro"][i] for s in seeds]) for i in (0, 1)] for r in ranks},
}


def stable_rank(sv):
    sv = np.asarray(sv)
    return float((sv ** 2).sum() / sv[0] ** 2)


check["stable_rank"] = [st([stable_rank(s[k]) for s in seeds]) for k in ("sv_W1", "sv_W2")]
check["lr"] = res["lr"]
check["lr_sweep"] = res["lr_sweep"]
check["wall_s"] = res["wall_s"]
check["config"] = res["config"]
json.dump(check, open(sys.argv[3], "w"), indent=1)

print("task A test acc", check["task_a_test_acc"])
print("lr", res["lr"])
for k, v in check["acc"].items():
    print(f"{k:8s} mean {v['mean']*100:.2f}  [{v['min']*100:.2f}, {v['max']*100:.2f}]  sd {v['sd']*100:.2f}")
for k, v in check["energy"].items():
    print(k, f"{v['raw']['mean']*100:.1f}% [{v['raw']['min']*100:.1f}, {v['raw']['max']*100:.1f}]  rounded {v['rounded']['mean']*100:.2f}")
print("params", fig["params"])
print("stable rank", check["stable_rank"])
print("subspace", json.dumps(check["subspace_sim"]))
print("dW_rel", json.dumps(check["dW_rel"]))
