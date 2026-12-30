#!/usr/bin/env python3
"""run_guess.py KERNEL INITRD DISK RUNNING OUT FILE...
Starts a 256 MiB guest (QEMU's emulator; QEMU offers guest memory for merging by default) that runs the programs named
in RUNNING, turns the host's page merging on, and runs ./guess beside it. Puts the host's settings back afterwards."""
import collections, json, os, signal, subprocess, sys, time

kernel, initrd, disk, running, out, *files = sys.argv[1:]
here = os.path.dirname(os.path.abspath(__file__))
KSM = "/sys/kernel/mm/ksm/"
get = lambda k: open(KSM + k).read().strip()
def put(k, v):
    with open(KSM + k, "w") as f: f.write(str(v))

signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))
before = {k: get(k) for k in ("run", "pages_to_scan")}
assert before["run"] == "0", "page merging is in use on this machine"
vm = subprocess.Popen(
    ["qemu-system-x86_64", "-accel", "tcg", "-cpu", "max", "-m", "256", "-smp", "1", "-nographic", "-no-reboot", "-nodefaults",
     "-serial", "stdio", "-drive", f"file={disk},format=raw,if=virtio,readonly=on", "-kernel", kernel, "-initrd", initrd,
     "-append", f"console=ttyS0 quiet panic=-1 transparent_hugepage=never run={running}"],
    stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, errors="replace")
try:
    for line in vm.stdout:
        print("guest:", line.rstrip())
        if "NEIGHBOUR UP" in line: break
    put("pages_to_scan", 2000); put("run", 1)
    t = subprocess.run([f"{here}/guess", "25", *files], stdout=subprocess.PIPE, text=True, check=True).stdout
    state = {k: int(get(k)) for k in ("full_scans", "pages_shared", "pages_sharing")}
finally:
    vm.kill(); vm.wait()
    put("run", 2); put("run", 0); put("pages_to_scan", before["pages_to_scan"])
times = collections.OrderedDict()
for line in t.splitlines():
    f, _, n = line.split(); times.setdefault(os.path.basename(f), []).append(int(n))
json.dump(dict(running=running.split(","), wait_s=25, ksm=state, ns=times), open(out, "w"))
for f, n in times.items(): s = sorted(n); print(f"{f:14} median {s[len(s)//2]:6} ns  over 800 ns: {sum(x > 800 for x in n):2}/{len(n)}  {s[:3]} {s[-3:]}")
print(state)
