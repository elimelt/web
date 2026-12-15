"""Times gloo AllReduce of one float32 buffer on 4 processes, for sizes from
4 KiB to 64 MiB, to fit the alpha-beta model T(S) = a + S/b used to choose a
bucket size. Each size: 3 warm-up and 15 timed calls, each preceded by a
barrier; the time of a call is the latest finish minus the earliest start over
the ranks.

Run (from notes/):
  OMP_NUM_THREADS=1 flock /tmp/dt-bench.lock python3 -m torch.distributed.run \
    --nproc_per_node 4 content/ml/training-systems/distributed/data-parallelism/allreduce_sweep.py --out <file>
"""
import argparse, json, os, sys
import torch
import torch.distributed as dist
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ddp_common import env_info, now  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("--out", required=True)
args = p.parse_args()
dist.init_process_group("gloo")
rank = dist.get_rank()
rows = []
for k in range(12, 27, 1):  # 4 KiB .. 64 MiB
    nbytes = 2 ** k
    buf = torch.ones(nbytes // 4)
    times = []
    for i in range(18):
        dist.barrier()
        t0 = now()
        dist.all_reduce(buf)
        t1 = now()
        se = torch.tensor([t0, -t1], dtype=torch.float64)
        dist.all_reduce(se, op=dist.ReduceOp.MIN)  # earliest start, latest finish
        if i >= 3:
            times.append(-se[1].item() - se[0].item())
    rows.append({"bytes": nbytes, "times": times})
if rank == 0:
    with open(args.out, "w") as f:
        json.dump({"env": env_info(), "rows": rows}, f)
dist.destroy_process_group()
