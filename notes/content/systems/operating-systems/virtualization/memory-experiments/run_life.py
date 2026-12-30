#!/usr/bin/env python3
"""run_life.py KERNEL INITRD MODE OUT
Boots a 1 GiB guest under QEMU's emulator, runs life.c in it, and samples the QEMU process's own anonymous memory
(RssAnon) beside the guest's MemFree. MODE: plain | report (free page reporting) | balloon.
In balloon mode the host asks for all but 400 MiB two seconds after the guest first frees its memory, and gives it
back four seconds after the guest's next mmap has been refused."""
import json, os, socket, subprocess, sys, threading, time

kernel, initrd, mode, out = sys.argv[1:5]
sock = f"/tmp/life-{mode}-{os.getpid()}.sock"
device = {"plain": [], "report": ["-device", "virtio-balloon-pci,free-page-reporting=on"], "balloon": ["-device", "virtio-balloon-pci"]}[mode]
vm = subprocess.Popen(
    ["qemu-system-x86_64", "-accel", "tcg", "-cpu", "max", "-m", "1024", "-smp", "1", "-nographic", "-no-reboot", "-nodefaults",
     "-serial", "stdio", "-qmp", f"unix:{sock},server,nowait", "-kernel", kernel, "-initrd", initrd,
     "-append", "console=ttyS0 quiet panic=-1 transparent_hugepage=never", *device],
    stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, errors="replace")
start = time.time()
host, guest, events = [], [], []
clock = lambda: round(time.time() - start, 2)
running = True

def sample():
    while running:
        try:
            for line in open(f"/proc/{vm.pid}/status"):
                if line.startswith("RssAnon"):
                    host.append([clock(), int(line.split()[1])])
        except OSError:
            return
        time.sleep(0.2)

def balloon(mib):
    s = socket.socket(socket.AF_UNIX); s.connect(sock); f = s.makefile("rw"); f.readline()
    for cmd in ({"execute": "qmp_capabilities"}, {"execute": "balloon", "arguments": {"value": mib << 20}}):
        f.write(json.dumps(cmd) + "\n"); f.flush(); f.readline()
    events.append([clock(), f"balloon {mib}"])

threading.Thread(target=sample, daemon=True).start()
seen = set()
for line in vm.stdout:
    if line.startswith("G "):
        _, _, free, total, what = line.split()
        guest.append([clock(), int(free), int(total), what])
        if mode == "balloon" and what not in seen:
            if what == "freed": threading.Timer(2, balloon, [400]).start()
            if what.startswith("refused"): threading.Timer(4, balloon, [1024]).start()
        seen.add(what)
    elif "report order" in line:
        events.append([clock(), line.strip()[line.strip().index("report order"):]])
    if "LIFE DONE" in line: break
running = False
vm.kill()
os.unlink(sock)
json.dump({"mode": mode, "guest_mib": 1024, "take_mib": 512, "host": host, "guest": guest, "events": events}, open(out, "w"))
