#!/usr/bin/env python3
"""shorten.py RAW: prints the first OOM report in a guest's log, shortened for
reading. Left out: the call trace, the swap line, most of the group's counters,
five of the table's twelve columns. Long lines are wrapped after a comma."""
import sys

COUNTERS = "anon file kernel shmem active_file inactive_file".split()
COLUMNS = [0, 4, 5, 7, 8, 10, 11]  # pid rss rss_anon rss_shmem pgtables_bytes oom_score_adj name

lines = open(sys.argv[1]).read().split("\n")
start = next(i for i, l in enumerate(lines) if "invoked oom-killer" in l)
end = next(i for i, l in enumerate(lines) if "Killed process" in l)

def wrap(line, width=64):
    row = ""
    for part in line.replace(", ", ",\0").replace(",", ",\1").replace("\1\0", "\0").split("\1"):
        for piece in part.replace("\0", " \0").split("\0"):
            if row.strip() and len(row + piece) > width:
                print(row.rstrip())
                row = "  "
            row += piece
    print(row)

skipped = False
for line in lines[start:end + 1]:
    words = line.split()
    if line.startswith("["):
        cells = line.replace("[  pid  ]", "pid").replace("[", " ").replace("]", " ").split()
        print("{:>3} {:>6} {:>8} {:>9} {:>14} {:>13} {}".format(*[cells[i] for i in COLUMNS]))
        skipped = False
    elif "oom" in line and "<" not in line and "+0x" not in line or line.startswith(("memory: usage", "Memory cgroup stats", "Tasks state")) or words and words[0] in COUNTERS:
        wrap(line)
        skipped = False
    elif not skipped:
        print("...")
        skipped = True
