"""Runs bench.c on each class of the corpus and writes throughput.json.

The frames of each class (corpus.py) go to a record file in ./data/, and
bench.c encodes and decodes every frame, one frame per call, for 0.5 s per
scheme and direction, in 5 runs. On a shared machine, run it pinned:

  cc -O2 -march=native -o data/bench bench.c
  flock /tmp/locks/bench.lock taskset -c 2,3 python3 bench.py
"""

import json
import platform
import struct
import subprocess
from pathlib import Path

from corpus import DATA, corpus

RUNS, SECONDS = 5, 0.5


def main():
    DATA.mkdir(exist_ok=True)
    out = {"runs": [], "cc": subprocess.run(["cc", "--version"], capture_output=True, text=True).stdout.splitlines()[0],
           "kernel": platform.release(), "flags": "-O2 -march=native"}
    for cls, sources in corpus().items():
        path = DATA / f"{cls}.bin"
        with open(path, "wb") as fh:
            for frames in sources.values():
                for f in frames:
                    fh.write(struct.pack("<H", len(f)) + f)
        res = subprocess.run([str(DATA / "bench"), str(path), str(RUNS), str(SECONDS)], capture_output=True, text=True, check=True)
        for line in res.stdout.splitlines():
            out["runs"].append({"class": cls, **json.loads(line)})
            print(cls, line, flush=True)
    Path("throughput.json").write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
