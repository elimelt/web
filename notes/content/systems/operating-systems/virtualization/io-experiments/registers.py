#!/usr/bin/env python3
"""registers.py KERNEL BUSYBOX READ_BLOCKS QUEUE_DEPTH OUT: what one 4 KiB read costs in register accesses, on four disks.

Boots a small Linux guest in QEMU without KVM. All memory-mapped and port registers are then functions in QEMU, and its
memory_region_ops trace events log each access with address, value and size. The guest reads 50 blocks from each disk, one
at a time. Then the virtqueue of the last read is copied out of guest memory, and read_queue_depth counts notifications and
interrupts of the virtio disk with 1 to 64 reads in flight. The programs must be linked statically.

ioeventfd=off keeps the virtio disk's notify register visible to the trace. indirect_desc=off keeps the three descriptors
of a request in the queue's own table instead of a table of their own.
"""
import collections, json, os, re, shutil, socket, struct, subprocess, sys, tempfile, time

kernel, busybox, read_blocks, queue_depth, out = sys.argv[1:6]
DISKS = {"ahci": "sda", "ide": "sdb", "nvme": "nvme0n1", "virtio-blk": "vda"}
INIT = """#!/bin/busybox sh
/bin/busybox --install -s /bin
mount -t proc proc /proc; mount -t sysfs sys /sys; mount -t devtmpfs dev /dev
echo READY
exec sh
"""


def initrd(tmp):
    root = f"{tmp}/root"
    for d in ("bin", "dev", "proc", "sys"): os.makedirs(f"{root}/{d}")
    for src, name in ((busybox, "busybox"), (read_blocks, "read_blocks"), (queue_depth, "queue_depth")): shutil.copy(src, f"{root}/bin/{name}")
    open(f"{root}/init", "w").write(INIT)
    for f in ("init", "bin/busybox", "bin/read_blocks", "bin/queue_depth"): os.chmod(f"{root}/{f}", 0o755)
    subprocess.run(f"cd {root} && find . | cpio -o -H newc --quiet > {tmp}/initrd", shell=True, check=True)
    return f"{tmp}/initrd"


class Guest:
    def __init__(self, tmp):
        disk = lambda n: open(f"{tmp}/{n}.img", "wb").truncate(64 << 20) and f"file={tmp}/{n}.img,format=raw"
        self.trace, self.buf, self.n = f"{tmp}/trace", b"", 0
        self.vm = subprocess.Popen(
            ["qemu-system-x86_64", "-accel", "tcg", "-cpu", "max", "-m", "256", "-smp", "1", "-kernel", kernel, "-initrd", initrd(tmp),
             "-append", "console=ttyS0 quiet", "-display", "none", "-vga", "none", "-nic", "none", "-no-reboot", "-D", self.trace,
             "-serial", f"unix:{tmp}/serial,server=on,wait=on", "-qmp", f"unix:{tmp}/qmp,server=on,wait=off",
             "-drive", disk("ide") + ",if=ide", "-device", "ahci,id=ahci", "-drive", disk("ahci") + ",if=none,id=b", "-device", "ide-hd,drive=b,bus=ahci.0",
             "-drive", disk("nvme") + ",if=none,id=c", "-device", "nvme,drive=c,serial=x",
             "-drive", disk("virtio") + ",if=none,id=d", "-device", "virtio-blk-pci,id=vd,drive=d,ioeventfd=off,indirect_desc=off,num-queues=1"])
        self.serial, qmp = self.connect(f"{tmp}/serial"), self.connect(f"{tmp}/qmp")
        self.serial.settimeout(100)
        self.until(b"READY")
        self.qmp = qmp.makefile("rw")
        self.qmp.readline()
        self.ask("qmp_capabilities")
        time.sleep(1)

    def connect(self, path):
        for _ in range(100):
            try:
                s = socket.socket(socket.AF_UNIX)
                s.connect(path)
                return s
            except OSError: time.sleep(0.1)
        raise SystemExit("QEMU did not start")

    def until(self, mark):
        while mark not in self.buf:
            self.buf += self.serial.recv(4096)
        text, self.buf = self.buf.split(mark, 1)
        return text.decode(errors="ignore")

    def ask(self, name, **args):
        self.qmp.write(json.dumps({"execute": name, "arguments": args}) + "\n")
        self.qmp.flush()
        while True:
            r = json.loads(self.qmp.readline())
            if "return" in r: return r["return"]
            if "error" in r: raise RuntimeError(r["error"])

    def monitor(self, line): return self.ask("human-monitor-command", **{"command-line": line})

    def run(self, command):
        self.n += 1
        self.serial.sendall(f'{command}; echo D""ONE{self.n}.\n'.encode())
        return self.until(f"DONE{self.n}.".encode())

    def memory(self, at, size):
        text = self.monitor(f"xp /{size}xb {at:#x}")
        return bytes(int(b, 16) for line in text.splitlines() for b in line.split(":")[1].split())


def accesses(path):
    for line in open(path, errors="ignore"):
        m = re.match(r"memory_region_ops_(read|write) cpu \S+ mr \S+ addr (\S+) value (\S+) size (\d) name '(.*)'", line)
        if m: yield m[1], m[5], int(m[2], 16), int(m[3], 16), int(m[4])


def per_read(rows):
    """The accesses between the two marks of each read. The device's interrupt is a write of its own to 0xfee00000."""
    reads, on = [], False
    for op, name, at, value, size in rows:
        if name.startswith("ioport80"):
            on = value == 200
            if on: reads.append([])
        elif on and name == "apic-msi":
            if at & 0xFFF == 0: reads[-1].append(["interrupt"])
        elif on and name != "serial": reads[-1].append([op, name, hex(at), hex(value), size])
    return reads


def queue(vm):
    status = vm.monitor("info virtio-queue-status /machine/peripheral/vd/virtio-backend 0")
    at = {k: int(re.search(rf"{k}: +(0x\w+)", status)[1], 16) for k in ("desc", "avail", "used")}
    size = int(re.search(r"num: +(\d+)", status)[1])
    flags, idx = struct.unpack("<HH", vm.memory(at["avail"], 4))
    last = (idx - 1) % size
    head = struct.unpack("<H", vm.memory(at["avail"] + 4 + 2 * last, 2))[0]
    chain, i = [], head
    while len(chain) < 3:  # header, data, status
        addr, length, fl, nxt = struct.unpack("<QIHH", vm.memory(at["desc"] + 16 * i, 16))
        chain.append(dict(index=i, address=hex(addr), length=length, flags=fl))
        i = nxt
    kind, _, sector = struct.unpack("<IIQ", vm.memory(int(chain[0]["address"], 16), 16))
    used = struct.unpack("<HH", vm.memory(at["used"], 4))
    return dict(size=size, avail=dict(flags=flags, idx=idx, head=head, used_event=struct.unpack("<H", vm.memory(at["avail"] + 4 + 2 * size, 2))[0]),
                descriptors=chain, header=dict(type=kind, sector=sector), status=vm.memory(int(chain[2]["address"], 16), 1)[0],
                used=dict(flags=used[0], idx=used[1], entry=struct.unpack("<II", vm.memory(at["used"] + 4 + 8 * last, 8)),
                          avail_event=struct.unpack("<H", vm.memory(at["used"] + 4 + 8 * size, 2))[0]))


with tempfile.TemporaryDirectory(dir="/tmp") as tmp:
    vm = Guest(tmp)
    try:
        release = vm.run("uname -r").split()[-1]
        for e in ("read", "write"): vm.monitor(f"trace-event memory_region_ops_{e} on")
        result = dict(guest=release, qemu=subprocess.run(["qemu-system-x86_64", "--version"], capture_output=True, text=True).stdout.splitlines()[0], disks={})
        for disk, dev in DISKS.items():
            open(vm.trace, "w").close()
            vm.run(f"sleep 1; read_blocks /dev/{dev} 50")
            reads = per_read(accesses(vm.trace))
            counts = collections.Counter(sum(a[0] != "interrupt" for a in r) for r in reads)
            result["disks"][disk] = dict(accesses_per_read=counts, interrupts_per_read=collections.Counter(sum(a[0] == "interrupt" for a in r) for r in reads), read_25=reads[24])
            print(disk, dict(counts))
        result["virtqueue"] = queue(vm)
        print(json.dumps(result["virtqueue"]))
        result["depths"] = []
        for run in (1, 2, 3):
            open(vm.trace, "w").close()
            done = [json.loads(l) for l in re.findall(r"\{.*\}", vm.run("queue_depth /dev/vda 0.5 1 virtio0-req mark"))]
            depth, seen = None, collections.defaultdict(collections.Counter)
            for op, name, at, value, size in accesses(vm.trace):
                if name.startswith("ioport80"): depth = value - 10 if value < 110 else None
                elif depth and "notify" in name: seen[depth]["kicks"] += 1
                elif depth and name == "apic-msi" and at & 0xFFF == 0: seen[depth]["interrupts"] += 1
            for d in done: result["depths"].append(dict(run=run, depth=d["depth"], reads=d["reads"], **seen[d["depth"]]))
        for d in result["depths"]: print(d["run"], d["depth"], d["reads"], round(d["kicks"] / d["reads"], 3), round(d["interrupts"] / d["reads"], 3))
        json.dump(result, open(out, "w"), indent=1)
    finally:
        vm.vm.kill()
        vm.vm.wait()
