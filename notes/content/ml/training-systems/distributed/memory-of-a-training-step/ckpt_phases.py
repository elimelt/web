"""Splits the step time of ckpt_bench.py's model into forward, backward and
optimizer step, without and with full checkpointing, to show where the
recomputation time goes. Run under the lock with one thread:

    OMP_NUM_THREADS=1 flock /tmp/dt-bench.lock python3 ckpt_phases.py
"""
import json
import statistics
import time

import torch

import ckpt_bench as C


def main():
    torch.set_num_threads(1)
    out = {}
    models = {m: C.build(m) for m in ["none", "selective", "full"]}
    rec = {m: {"forward": [], "backward": [], "optimizer": []} for m in models}
    for r in range(5):
        for mode, (m, opt, ids, tgt) in models.items():
            C.step(m, opt, ids, tgt)
            for _ in range(2):
                opt.zero_grad(set_to_none=True)
                t0 = time.perf_counter()
                with torch.autocast("cpu", torch.bfloat16):
                    loss = m(ids, tgt, torch.bfloat16)
                t1 = time.perf_counter()
                loss.backward()
                t2 = time.perf_counter()
                opt.step()
                t3 = time.perf_counter()
                rec[mode]["forward"].append(t1 - t0)
                rec[mode]["backward"].append(t2 - t1)
                rec[mode]["optimizer"].append(t3 - t2)
    for mode, d in rec.items():
        out[mode] = {k: dict(median=statistics.median(v), min=min(v), max=max(v)) for k, v in d.items()}
        print(mode, {k: f"{statistics.median(v):.3f} [{min(v):.3f}, {max(v):.3f}]" for k, v in d.items()})
    json.dump(out, open("ckpt-phases.json", "w"), indent=1)


if __name__ == "__main__":
    main()
