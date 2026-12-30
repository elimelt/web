"""Writes the figures' data from the recorded runs: medians of the times, and
bytes and answers from the first run. Run it in this folder."""
import json
import statistics
from pathlib import Path

HERE = Path(__file__).parent
FIGURES = HERE.parents[4] / "src/figures/systems/operating-systems/ebpf/hooks"


def read(name):
    return [json.loads(line) for line in (HERE / name).read_text().splitlines()]


def median(rows, key, name):
    return round(statistics.median(r["ns"] for r in rows if r.get(key) == name), 1)


every = read("every.jsonl")
rows, at = [], 0
for r in every[1:]:
    if len(rows) == 8:
        break
    if "insn" in r:
        rows.append({"at": at, "insn": r["insn"], **{k: r[k] for k in ("before", "attached", "after", "first", "second", "next")}, "ns": median(every, "insn", r["insn"])})
        at += len(r["before"].split())
stack = [r for r in every if "stack" in r][:2]
guest = read("guest.jsonl")
fixed = [r for r in guest if len(r.get("below", [])) == 20]
kernel = [r for r in guest if r.get("optimize") == 1]
hooks = {r["hook"]: r for r in guest if "hook" in r}

for r in kernel:
    r["insn"] = "nop" if r["insn"] == "call __fentry__" else r["insn"]
    r["instructions"] = round(r["instructions"])
    del r["optimize"]

(FIGURES / "plant/data.json").write_text(json.dumps({"user": {"rows": rows}, "kernel": {"text": hooks["none"]["text"], "rows": kernel}}, indent=1) + "\n")
(FIGURES / "red-zone/data.json").write_text(json.dumps({"before": stack[0], "nop5": stack[1], "nop10": fixed[1]}) + "\n")
