"""python3 summary.py results/seed*.json > summary.txt     Means and ranges over the seeds; also writes dpo-run.json for the figure."""
import json, os, sys

runs = [json.load(open(p)) for p in sys.argv[1:]]
keep = {"good": lambda c: c["held"][0], "bad": lambda c: c["held"][1], "happy": lambda c: 100 * c["happy"], "fit": lambda c: c["fit"],
        "good_trained_on": lambda c: c["train"][0], "bad_trained_on": lambda c: c["train"][1], "wins": lambda c: 100 * c["wins"][1]}
out = dict(seeds=len(runs), pairs=[r["pairs"] for r in runs], arms={})
print(len(runs), "seeds; pairs (trained on, held out):", *(tuple(p) for p in out["pairs"]), "; CPU minutes", round(sum(r["cpu_minutes"] for r in runs), 1))
print("Mean over seeds [lowest, highest]. good, bad: change in log-probability of the answer, nats. fit: log-probability per token of fresh stories under the starting model.")
for arm in runs[0]["arms"]:
    logs = [r["arms"][arm] for r in runs]
    steps = [int(s) for s in logs[0]["checks"]]
    a = out["arms"][arm] = dict(steps=steps)
    for k, f in keep.items():
        v = [[f(l["checks"][str(s)]) for l in logs] for s in steps]
        a[k] = [[round(x, 2) for x in (sum(r) / len(r), min(r), max(r))] for r in v]
    # Loss of the batches around each checkpoint, since one batch of 16 is noisy.
    a["loss"] = [round(sum(sum(w := l["loss"][max(0, s - 2):s + 3]) / len(w) for l in logs) / len(logs), 4) for s in steps]
    print(f"\n{arm}\n step   loss " + "".join(f"{k:>26}" for k in keep))
    for i, s in enumerate(steps):
        print(f"{s:5}  {a['loss'][i]:.3f} " + "".join(f"{a[k][i][0]:9.2f} [{a[k][i][1]:.1f}, {a[k][i][2]:.1f}]".rjust(26) for k in keep))
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "dpo-run.json"), "w"), separators=(",", ":"))
