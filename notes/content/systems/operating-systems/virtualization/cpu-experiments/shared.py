#!/usr/bin/env python3
# shared.py RUN...: exits by cause for three jobs, from the counts that lab/jobs/feat.sh prints. Writes one JSON object.
import json, os, re, sys

JOBS = {"clock": 4, "sleep": 8, "turns": 10}  # number of marks passed before the job (feat.c)
out = {}
for path in sys.argv[1:]:
    text = open(path, errors="replace").read()
    assert "ENDCOUNTS" in text and not re.search(r"overrun: [1-9]|dropped events: [1-9]", text), path
    run = out[os.path.basename(path).split(".")[0]] = {}
    for job, mark in JOBS.items():
        n = {(k, r): int(c) for k, r, c in re.findall(rf"^([XUWH]) {mark} (\S+) (\d+)", text, re.M)}
        g = lambda *keys: sum(n.get(k, 0) for k in keys)
        total = sum(c for (k, _), c in n.items() if k == "X") - 1  # without the mark
        row = {
            "read": g(("U", "KVM_EXIT_MMIO")),  # the clock, out to QEMU
            "send": g(("W", "msr_write_830"), ("H", "0xa")),
            "done": g(("W", "msr_write_80b")),
            "halt": g(("X", "hlt")),
            "timer": g(("W", "msr_write_6e0"), ("W", "msr_write_838")),
            "arrive": g(("X", "interrupt"), ("X", "vintr")),
        }
        row["other"] = total - sum(row.values())
        assert row["other"] >= 0, (path, job, row, total)
        run[job] = row
print(json.dumps(out, indent=1))
