"""Run pool_bench for a list of configurations and summarize each run.

usage: python3 run_pool.py <out.jsonl> <c> <dist> <n_per_run> <seeds> <rho>... 
Each line of out.jsonl is one run: mode, c, rho, dist, seed and summary statistics
of response time (client send to client receive), waiting time (send to worker
start) and achieved service time, all in units of the nominal mean service time.
"""
import json, subprocess, sys, time, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
BIN = os.path.join(HERE, "pool_bench")
PORT = 8702
MEAN_US = 1000.0

def p_wait(mode, c, sent, start, end, worker, ok, keep):
    """Fraction of requests that found every server they could use busy when sent."""
    waited = np.zeros(len(sent), bool)
    groups = [np.ones(len(sent), bool)] if mode != "separate" else [worker == i for i in range(c)]
    servers = c if mode == "shared" else 1
    for g in groups:
        g = g & ok
        st, en = np.sort(start[g]), np.sort(end[g])
        busy = np.searchsorted(st, sent[g], "right") - np.searchsorted(en, sent[g], "right")
        waited[g] = busy >= servers
    return float(waited[keep].mean())

def turnaround(c, sent, start, end, worker, ok, keep):
    """Mean idle gap (us) between a worker finishing one request and starting the
    next, over pairs where the next request was already sent: per-request
    overhead outside the timed service (reply send, next receive)."""
    gaps = []
    for i in range(c):
        g = np.flatnonzero((worker == i) & ok & keep)
        g = g[np.argsort(start[g])]
        a, b = g[:-1], g[1:]
        busy = sent[b] < end[a]
        gaps.append((start[b] - end[a])[busy])
    g = np.concatenate(gaps)
    return float(g.mean() / 1000.0) if len(g) else float("nan")

def one(mode, c, rho, dist, n, seed, tmp):
    srv = subprocess.Popen([BIN, "server", mode, str(c), str(PORT)], stdout=subprocess.PIPE, text=True)
    assert srv.stdout.readline().strip() == "ready"
    try:
        r = subprocess.run([BIN, "client", str(PORT), str(c), str(rho), str(MEAN_US), dist, str(n), str(seed),
                            "1" if mode == "fast" else "0", tmp], capture_output=True, text=True)
    finally:
        srv.kill(); srv.wait()
    d = np.fromfile(tmp, dtype=np.uint64).reshape(-1, 7).astype(np.float64)
    os.remove(tmp)
    sched, sent, start, end, recv, svc, worker = d.T
    ok = recv > 0
    w = n // 20  # drop the first 5% as warmup
    keep = ok.copy(); keep[:w] = False
    S = MEAN_US * 1000.0
    R = (recv - sent)[keep] / S
    W = (start - sent)[keep] / S
    X = (end - start)[keep] / S
    asked = svc[keep] / S / (c if mode == "fast" else 1)
    late = (sent - sched)[keep] / 1000.0
    pct = lambda v, q: float(np.percentile(v, q))
    return dict(mode=mode, c=c, rho=rho, dist=dist, seed=seed, n=n, received=int(ok.sum()),
                R_mean=float(R.mean()), R_p50=pct(R, 50), R_p99=pct(R, 99), R_p999=pct(R, 99.9),
                W_mean=float(W.mean()), P_wait=p_wait(mode, c, sent, start, end, worker, ok, keep),
                svc_mean=float(X.mean()), svc_asked_mean=float(asked.mean()),
                svc_overrun_us=float((X - asked).mean() * MEAN_US),
                svc_cv2=float(X.var() / X.mean() ** 2),
                turnaround_us=turnaround(c, sent, start, end, worker, ok, keep),
                reply_us_mean=float((recv - end)[keep].mean() / 1000.0),
                send_late_us_mean=float(late.mean()), send_late_us_p99=pct(late, 99),
                workers=[int((worker[keep] == i).sum()) for i in range(c)])

if __name__ == "__main__":
    out, c, dist, n, seeds = sys.argv[1], int(sys.argv[2]), sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
    rhos = [float(x) for x in sys.argv[6:]]
    tmp = f"/tmp/r10-pooling-run.bin"
    done = set()
    if os.path.exists(out):
        for line in open(out):
            d = json.loads(line)
            done.add((d["mode"], d["c"], d["rho"], d["dist"], d["seed"]))
    with open(out, "a") as f:
        for rho in rhos:
            for seed in range(seeds):
                for mode in ("separate", "shared", "fast"):
                    if (mode, c, rho, dist, seed) in done:
                        continue  # resumable: skip runs already recorded
                    t = time.time()
                    res = one(mode, c, rho, dist, n, seed, tmp)
                    res["wall_s"] = round(time.time() - t, 1)
                    f.write(json.dumps(res) + "\n"); f.flush()
                    print(mode, rho, seed, f"R={res['R_mean']:.3f} p99={res['R_p99']:.2f} "
                          f"svc={res['svc_mean']:.4f} over={res['svc_overrun_us']:.1f}us "
                          f"late={res['send_late_us_mean']:.1f}us recv={res['received']}", flush=True)
