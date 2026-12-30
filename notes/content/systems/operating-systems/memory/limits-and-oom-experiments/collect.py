#!/usr/bin/env python3
"""collect.py: gathers what the guests printed into the files under results/."""
import glob, re, sys, os
out, res = sys.argv[1], sys.argv[2]
os.makedirs(res, exist_ok=True)
rows, seen = [], set()
for f in sorted(glob.glob(out + "/7.4-v*.txt") + glob.glob(out + "/6.18-v*.txt") + [out + "/v-7.4-a.txt", out + "/v-test.txt"]):
    kernel = "6.18" if "6.18" in os.path.basename(f) else "7.4"
    for l in open(f):
        m = re.match(r"CASE (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) (\S+) (\d) :(.*)\| (.+?) job=(\d+) err=(-?\d+) alive=(\S+) charged=(\d+)", l)
        if not m: continue
        g = m.groups(); key = (kernel,) + g[1:8] + (g[0],)
        if key in seen: continue
        seen.add(key)
        rows.append("\t".join([kernel, *g[1:8], g[8].strip() or "-", g[9], g[10], g[13]]))
open(res + "/victims.tsv", "w").write("kernel\tasks\tserver\tadj\thelper\tadj\tjob_adj\toom_group\tkilled@job_MB\tend\tjob_MB\tcharged_MB\n" + "\n".join(rows) + "\n")
def grep(name, pattern, files):
    with open(f"{res}/{name}", "w") as o:
        for f in sorted(files):
            k = "6.18" if "6.18" in os.path.basename(f) else "7.4"
            for l in open(f):
                if re.match(pattern, l): o.write(k + " " + re.sub(r"\boom_score \d+", "", re.sub(r" (low|high|max|oom|oom_kill|oom_group_kill|sock_throttled) 0(?= |$)", "", l)).rstrip() + "\n")
grep("kinds.txt", "KIND", glob.glob(out + "/*-k.txt"))
grep("levels.txt", "ONE|TWO|some|full", glob.glob(out + "/[67].*-l?.txt"))
grep("guard.txt", "GUARD", glob.glob(out + "/7.4-g?.txt"))
grep("after-and-machine.txt", "AFTER|THEN|CASE|MemTotal|oom_score", glob.glob(out + "/7.4-m.txt"))
print(len(rows), "cases")
