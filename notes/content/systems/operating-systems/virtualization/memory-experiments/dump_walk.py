#!/usr/bin/env python3
"""dump_walk.py KERNEL INITRD OUT
Boots a host (AMD machine emulated by QEMU, with nested paging) that runs a guest under KVM, waits until hold.c spins in
the guest, copies the host's whole physical memory to a file, and hands it to walk.py."""
import json, os, re, socket, subprocess, sys, tempfile, time

kernel, initrd, out = sys.argv[1:4]
with tempfile.TemporaryDirectory(dir="/tmp") as tmp:
    sock, dump = f"{tmp}/qmp", f"{tmp}/mem"
    vm = subprocess.Popen(
        ["qemu-system-x86_64", "-accel", "tcg,thread=multi", "-cpu", "EPYC,+svm,+npt", "-m", "1536", "-smp", "2", "-nographic",
         "-no-reboot", "-nodefaults", "-serial", "stdio", "-qmp", f"unix:{sock},server,nowait", "-kernel", kernel, "-initrd", initrd,
         "-append", "console=ttyS0 quiet panic=-1 job1=walk transparent_hugepage=never"],
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, errors="replace")
    for line in vm.stdout:
        if m := re.search(r"HOLD (0x\w+) (0x\w+) (0x\w+)", line): break
    time.sleep(2)
    s = socket.socket(socket.AF_UNIX); s.connect(sock); f = s.makefile("rw"); f.readline()
    for cmd, args in (("qmp_capabilities", {}), ("stop", {}), ("pmemsave", dict(val=0, size=1536 << 20, filename=dump))):
        f.write(json.dumps({"execute": cmd, "arguments": args}) + "\n"); f.flush()
        while "event" in json.loads(f.readline()): pass
    vm.kill()
    sys.exit(subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "walk.py"), dump, out, *m.groups()]).returncode)
