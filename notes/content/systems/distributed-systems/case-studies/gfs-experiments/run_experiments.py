"""Run every configuration of push.py and write results.jsonl.

Each configuration runs as 3 separate invocations of 2 warmup + 10 timed
pushes of 1,000,000 bytes, so each row of the summary has 30 timed pushes.

    flock /tmp/locks/bench.lock taskset -c 2,3 python3 run_experiments.py > results.jsonl
"""
import subprocess
import sys

CONFIGS = []
for piece in (1024, 4096, 16384, 65536, 262144, 1_000_000):
    CONFIGS.append(["chain", str(piece)])
CONFIGS.append(["star", "65536"])
for lat in ("0.5", "1.0"):
    CONFIGS.append(["chain", "65536", "--latency-ms", lat])
for r in ("1", "2", "4", "5"):
    CONFIGS.append(["chain", "65536", "--replicas", r])

for cfg in CONFIGS:
    for rep in range(3):
        out = subprocess.run([sys.executable, "push.py", *cfg, "--runs", "10", "--warmup", "2"],
                             check=True, capture_output=True, text=True).stdout
        sys.stdout.write(out)
        sys.stdout.flush()
