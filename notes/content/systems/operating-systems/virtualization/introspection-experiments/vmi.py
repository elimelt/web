#!/usr/bin/env python3
"""Reconstruct a Linux guest's process list from a raw guest-physical memory image,
using only: the image, the vCPU's CR3/CR4 at pause time, System.map, and structure
offsets from the kernel's BTF (pahole). No guest cooperation.
usage: vmi.py RUNDIR SYSTEM.MAP"""
import sys, json, re, struct, time
run, sysmap = sys.argv[1], sys.argv[2]
mem = open(f'{run}/mem.raw','rb').read()
cap = json.load(open(f'{run}/capture.json'))
regs = cap['regs']
cr3 = int(re.search(r'CR3=([0-9a-f]+)', regs).group(1), 16)
cr4 = int(re.search(r'CR4=([0-9a-f]+)', regs).group(1), 16)
la57 = bool(cr4 & (1 << 12))
sym = {}
for l in open(sysmap):
    a, t, n = l.split(); sym[n] = int(a, 16)
# structure offsets from `pahole -F btf -C task_struct vmlinux` (Ubuntu 6.8.0-155-generic)
OFF = dict(tasks=2280, mm=2360, pid=2488, tgid=2492, real_parent=2504, comm=3032)
def q(pa): return struct.unpack_from('<Q', mem, pa)[0]
PHYS = 0x000ffffffffff000
def translate(va, trace=None):
    """Walk the guest's own page tables (4- or 5-level x86-64) in the memory image."""
    levels = [('PML5', 48), ('PML4', 39), ('PDPT', 30), ('PD', 21), ('PT', 12)]
    if not la57: levels = levels[1:]
    table = cr3 & PHYS & ~0x1000          # clear PCID bits and PTI's user-half bit
    for name, shift in levels:
        idx = (va >> shift) & 0x1ff
        ea = table + idx * 8
        e = q(ea)
        if trace is not None: trace.append(dict(level=name, table=table, index=idx, entry_pa=ea, entry=e))
        if not e & 1: return None
        if name in ('PDPT', 'PD') and e & 0x80:   # 1 GiB or 2 MiB leaf
            size = 1 << shift
            return (e & PHYS & ~(size - 1)) | (va & (size - 1))
        table = e & PHYS
    return table | (va & 0xfff)
t0 = time.perf_counter()
# 1. Locate the kernel by content: the banner string in physical memory.
# The string also appears in page-cache and user copies; KASLR moves the kernel in 2 MiB
# steps physically and virtually, so the real one shares linux_banner's low 21 bits.
cands = [m for m in re.finditer(rb'Linux version 6\.8\.0[^\x00]{0,200}', mem)]
banner = [m for m in cands if (m.start() ^ sym['linux_banner']) & 0x1fffff == 0][0]
banner_pa = banner.start()
# 2. Undo virtual KASLR: try every 2 MiB-aligned shift until linux_banner's VA maps to that PA.
for k in range(0, 1 << 30, 1 << 21):
    if translate(sym['linux_banner'] + k) == banner_pa:
        shift = k; break
t1 = time.perf_counter()
def rd(va, n):
    out = b''
    while n:
        pa = translate(va); take = min(n, 4096 - (va & 0xfff))
        out += mem[pa:pa + take]; va += take; n -= take
    return out
def rq(va): return struct.unpack('<Q', rd(va, 8))[0]
def ri(va): return struct.unpack('<i', rd(va, 4))[0]
# 3. Walk init_task.tasks, the circular list of all thread-group leaders.
init = sym['init_task'] + shift
procs = []; reads = 0
head = init + OFF['tasks']; cur = rq(head)
procs.append((ri(init + OFF['pid']), rd(init + OFF['comm'], 16).split(b'\0')[0].decode(), 0))
while cur != head:
    t = cur - OFF['tasks']
    pid = ri(t + OFF['pid']); comm = rd(t + OFF['comm'], 16).split(b'\0')[0].decode(errors='replace')
    ppid = ri(rq(t + OFF['real_parent']) + OFF['pid']); mm = rq(t + OFF['mm'])
    procs.append((pid, comm, ppid, mm != 0)); cur = rq(cur)
t2 = time.perf_counter()
trace = []; translate(init + OFF['comm'], trace)
res = dict(n_banner_copies=len(cands), la57=la57, cr3=cr3, banner_pa=banner_pa, banner=banner.group(0).decode(errors='replace')[:120],
           kaslr_shift=shift, init_task_va=init, init_task_pa=translate(init), procs=procs,
           comm_walk=trace, t_locate_s=t1 - t0, t_walk_s=t2 - t1)
json.dump(res, open(f'{run}/vmi.json', 'w'), indent=1)
print(f"LA57={la57} CR3={cr3:#x} banner@{banner_pa:#x} KASLR shift={shift:#x} init_task={init:#x}->{translate(init):#x}")
print(f"{len(procs)} tasks; locate {1e3*(t1-t0):.1f} ms, walk {1e3*(t2-t1):.1f} ms")
for p in procs: print(p)
