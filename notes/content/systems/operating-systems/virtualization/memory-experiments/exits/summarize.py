#!/usr/bin/env python3
# summarize.py RUN...: exits per operation from the counted runs. Interrupt, vintr, io and hlt exits come mostly from the guest's clock ticks, so they are shown apart.
import collections, re, sys
# The guest's log drops some OP lines (the kernel limits writes to /dev/kmsg), so the order of the operations is written down here too.
OPS = [("nothing", 1000), ("rdtsc", 1000), ("getpid", 1000), ("clock_gettime", 1000), ("cpuid", 1000), ("int3", 1000), ("ud2", 1000), ("page-fault-recycled", 1000), ("mprotect", 1000), ("vfork-exit-wait", 100), ("fork-exit-wait", 100), ("sleep-1ms", 100), ("futex-same-cpu", 500), ("futex-cross-cpu", 500)]
for f in sys.argv[1:]:
    t = open(f, errors="replace").read(); names = {}
    for i, n, k in re.findall(r"OP (\d+) (\S+) (\d+)", t): names[2 + int(i) + 1] = (n, int(k)); assert OPS[int(i) // 2] == (n, int(k)) or n.startswith("fork")
    seg = collections.defaultdict(dict)
    for kind, m, r, c in re.findall(r"^([XU]) +(\d+) (\S+) (\d+)\s*$", t, re.M): seg[(kind, int(m))][r] = int(c)
    print("==", f, re.findall(r"L2 up.*", t)[:1], "cut short" if "ENDCOUNTS" not in t else "")
    names = {2 + 2 * i + 1: o for i, o in enumerate(OPS)} if names else {1: ("fork+exec", 200)}
    for m, (n, k) in sorted(names.items()):
        x = dict(seg[("X", m)]); tick = {a: x.pop(a) for a in ("interrupt", "vintr", "io", "hlt") if a in x}
        if x.get("cpuid"): x["cpuid"] -= 1
        print(f"  {n:22} x{k:<5} total {sum(seg[('X', m)].values()):6}", {a: b for a, b in sorted(x.items(), key=lambda z: -z[1]) if b}, "| ticks", tick, "| to VMM", sum(seg[("U", m)].values()))
