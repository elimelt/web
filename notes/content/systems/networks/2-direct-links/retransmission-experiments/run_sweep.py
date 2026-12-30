"""Run the UDP ARQ sweep and compare each run with the slot model.

  taskset -c 2,3 python3 run_sweep.py PORT results.jsonl [config ...]
  taskset -c 2,3 python3 run_sweep.py PORT windows.jsonl gbn:3 sr:3 ...   (loss 0.05 only)

Appends one JSON line per run; runs already in the file are skipped, so the
sweep can be split into chunks. Efficiency is delivered frames per slot:
N / ((last in-order delivery - first slot start) / SLOT).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import arq_model  # noqa: E402
import udp_arq  # noqa: E402

A = 4            # one-way delay, slots
T_O = 2 * A + 3  # timer: fires 3 slots after the ACK is due
PS = [0.0, 0.02, 0.05, 0.1, 0.2]
SEEDS = [1, 2, 3]
CONFIGS = {        # name: (proto, W, N)
    "sw": ("gbn", 1, 200),
    "gbn12": ("gbn", 12, 1500),
    "sr12": ("sr", 12, 1500),
    "sr32": ("sr", 32, 1500),
}
SLOT = udp_arq.SLOT


def model_run(proto, W, N, p, seed):
    horizon = 50 * N + 1000
    sends, delivered = arq_model.simulate(proto, W, A, p, seed, horizon, T_O, n_frames=N)
    assert len(delivered) >= N, "model did not finish"
    return {"eff": N / delivered[N - 1], "sends": sum(1 for s in sends if s[0] <= delivered[N - 1])}


def one(port, name, p, seed):
    proto, W, N = CONFIGS[name]
    py = sys.executable
    script = os.path.join(HERE, "udp_arq.py")
    with tempfile.TemporaryDirectory(prefix="r10-arq-") as d:
        rx_out, tx_out = os.path.join(d, "rx.json"), os.path.join(d, "tx.json")
        shim = subprocess.Popen([py, script, "shim", str(port), str(A), str(p), str(seed)])
        time.sleep(0.15)
        rx = subprocess.Popen([py, script, "receiver", str(port), proto, str(W), str(N), rx_out])
        time.sleep(0.1)
        try:
            subprocess.run([py, script, "sender", str(port), proto, str(W), str(N), str(T_O), tx_out],
                           check=True, timeout=300)
            for _ in range(50):
                if os.path.exists(rx_out):
                    break
                time.sleep(0.05)
            time.sleep(0.05)
            rxr = json.load(open(rx_out))
            txr = json.load(open(tx_out))
        finally:
            rx.kill()
            shim.kill()
            rx.wait()
            shim.wait()
    elapsed_slots = (rxr["last_delivery"] - txr["t0"]) / SLOT
    m = model_run(proto, W, N, p, seed)
    return {
        "config": name, "proto": proto, "W": W, "N": N, "a": A, "timeout": T_O, "p": p, "seed": seed,
        "eff": N / elapsed_slots, "model_eff": m["eff"], "sends": txr["sends"], "model_sends": m["sends"],
        "closed_form": arq_model.closed_form(proto, W, A, p, T_O),
        "discards": rxr["discards"], "dups": rxr["dups"], "bad": rxr["bad"],
        "rtt_p50": txr["rtt_p50"], "rtt_p99": txr["rtt_p99"],
        "rtt_max": txr["rtt_max"],
    }


def main():
    port = int(sys.argv[1])
    out = sys.argv[2]
    names = sys.argv[3:] or list(CONFIGS)
    for name in names:  # "sr:21" is Selective Repeat with a window of 21
        if ":" in name:
            CONFIGS[name] = (name.split(":")[0], int(name.split(":")[1]), 1500 if name.split(":")[1] != "1" else 200)
    done = set()
    if os.path.exists(out):
        for line in open(out):
            r = json.loads(line)
            done.add((r["config"], r["p"], r["seed"]))
    for name in names:
        for p in [0.05] if ":" in name else PS:
            for seed in SEEDS:
                if (name, p, seed) in done:
                    continue
                r = one(port, name, p, seed)
                with open(out, "a") as f:
                    f.write(json.dumps(r) + "\n")
                print(f"{name} p={p} seed={seed} eff={r['eff']:.4f} model={r['model_eff']:.4f} "
                      f"cf={r['closed_form']:.4f} sends={r['sends']}/{r['model_sends']} "
                      f"rtt50={r['rtt_p50']:.2f} rtt99={r['rtt_p99']:.2f}", flush=True)


if __name__ == "__main__":
    main()
