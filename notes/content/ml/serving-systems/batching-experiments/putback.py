"""How often a full server puts a request back when nobody knows how long its
answer will be. Uses the block-by-block replay of the memory management note
(../memory-management/kvsim.py): a request takes 16-token blocks as it grows,
and when none is left the newest request gives up its own and starts over.

    python3 putback.py WORK_DIR    # about 10 seconds; writes putback.json

WORK_DIR is the one of replay.py. "reserve" is the share of the blocks that
must stay free when a request is let in.
"""

import json
import random
import sys
from pathlib import Path

from replay import HERE, SLOTS, fetch, fits

sys.path.insert(0, str(HERE.parent / "memory-management"))
from kvsim import simulate  # noqa: E402

trace = [(int(r["ContextTokens"]), int(r["GeneratedTokens"])) for r in fetch("trace", sys.argv[1])]
rng = random.Random(1)
lecture = [(1000, rng.randint(1, 4000)) for _ in range(4000)]   # the class example: answers of up to 4K, all lengths equally likely
out = {}
for name, pairs in (("trace", trace), ("lecture", lecture)):
    for reserve in (0.01, 0.0):
        r = simulate(pairs, "paged", SLOTS, block=16, watermark=reserve)
        out[f"{name} {reserve}"] = dict(formula=fits(pairs, SLOTS)["weighted"], running=r["running"],
                                        put_back_per_request=r["preemptions"] / len(pairs),
                                        reread_per_written=r["recomputed_tokens"] / r["generated_tokens"])
        print(name, reserve, out[f"{name} {reserve}"], flush=True)
(Path(HERE) / "putback.json").write_text(json.dumps(out, indent=1) + "\n")
