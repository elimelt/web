"""Boots a Linux 7.4 guest in QEMU with its memory in a file, and finds the kernel in it from outside.
Needs KDIR (a kernel built from lab.config, with vmlinux and System.map), BZIMAGE and INITRD (busybox, lab-init as /init, spin.c as /bin/spin)."""
import json, mmap, os, re, socket, struct, subprocess, time
from outside import FRAME, translate

SIZE = 256 << 20


class Qmp:
    def __init__(self, path):
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.connect(path)
        self.file = self.sock.makefile("rw")
        self.file.readline()
        self.cmd("qmp_capabilities")

    def cmd(self, name, **args):
        self.file.write(json.dumps({"execute": name, "arguments": args}) + "\n")
        self.file.flush()
        while True:
            reply = json.loads(self.file.readline())
            if "error" in reply:
                raise RuntimeError(reply["error"])
            if "return" in reply:
                return reply["return"]

    def hmp(self, line):
        return self.cmd("human-monitor-command", **{"command-line": line})


def member(struct_name, field):
    text = subprocess.run(["pahole", "-C", struct_name, os.environ["KDIR"] + "/vmlinux"], capture_output=True, text=True).stdout
    return int(re.search(r"[ *]" + field + r"(?:\[\w+\])?(?: __attribute__.*?)?;\s*/\*\s*(\d+)", text)[1])


class Guest:
    def __init__(self, out, work):
        os.makedirs(out, exist_ok=True)
        self.symbol = {n: int(a, 16) for a, _, n in map(str.split, open(os.environ["KDIR"] + "/System.map"))}
        self.offset = {f: member("task_struct", f) for f in ("tasks", "mm", "pid", "pid_links", "real_parent", "comm")}
        self.offset["pgd"] = member("mm_struct", "pgd")
        self.recorded = {}
        ram = out + "/mem.raw"
        self.process = subprocess.Popen(
            ["qemu-system-x86_64", "-accel", "tcg", "-cpu", "max", "-m", "256", "-smp", "1", "-machine", "pc,memory-backend=r",
             "-object", f"memory-backend-file,id=r,size=256M,mem-path={ram},share=on", "-kernel", os.environ["BZIMAGE"],
             "-initrd", os.environ["INITRD"], "-append", f"console=ttyS0 quiet pti=on work={work}", "-display", "none", "-no-reboot",
             "-serial", f"unix:{out}/serial.sock,server=on,wait=on", "-qmp", f"unix:{out}/qmp.sock,server=on,wait=off"],
            stderr=subprocess.DEVNULL)
        time.sleep(1)
        self.serial = socket.socket(socket.AF_UNIX)
        self.serial.connect(out + "/serial.sock")
        self.serial.settimeout(60)
        self.unread = self.log = b""
        self.asked = 0
        self.until(b"READY")
        time.sleep(3)
        self.qmp = Qmp(out + "/qmp.sock")
        self.file = open(ram, "r+b")
        self.memory = mmap.mmap(self.file.fileno(), SIZE)
        os.unlink(ram)

    def until(self, mark):
        while mark not in self.unread:
            got = self.serial.recv(4096)
            self.unread += got
            self.log += got
        end = self.unread.index(mark) + len(mark)
        text, self.unread = self.unread[:end], self.unread[end:]
        return text.decode(errors="ignore").replace("\r", "")

    def shell(self, line):
        """Types a line at the guest's own shell and returns what it printed."""
        self.asked += 1
        self.serial.sendall(f'{line}; echo D""ONE{self.asked}.\n'.encode())
        text = self.until(f"DONE{self.asked}.".encode())
        return text[: text.rindex(f"DONE{self.asked}.")]

    def cr3(self):
        return int(re.search(r"CR3=([0-9a-f]+)", self.qmp.hmp("info registers"))[1], 16)

    def word(self, pa):
        value = struct.unpack_from("<Q", self.memory, pa)[0]
        self.recorded[pa] = value
        return value

    def read(self, va):
        return self.word(translate(self.word, self.at, va & (1 << 64) - 1))

    def write(self, va, value):
        struct.pack_into("<Q", self.memory, translate(self.word, self.at, va), value)

    def locate(self):
        """Finds where this boot put the kernel: try every 2 MiB step until its banner is at the banner's address."""
        self.at = self.cr3()
        banner = self.symbol["linux_banner"]
        copies = [m.start() for m in re.finditer(rb"Linux version 7\.4\.0", self.memory)]
        real = [pa for pa in copies if (pa ^ banner) & 0x1FFFFF == 0]
        for step in range(512):
            try:
                found = translate(self.word, self.at, banner + (step << 21))
            except (LookupError, struct.error):
                continue
            if found in real:
                break
        else:
            raise SystemExit("kernel not found")
        self.recorded.clear()
        self.shift = step << 21
        self.init_task = self.symbol["init_task"] + self.shift
        self.physical_base = self.read(self.symbol["page_offset_base"] + self.shift)
        return dict(copies=len(copies), matching=len(real), tries=step + 1, shift=hex(self.shift))

    def table_of(self, task):
        """The page table a task's memory uses, or None for a kernel thread."""
        mm = self.read(task + self.offset["mm"])
        return self.read(mm + self.offset["pgd"]) - self.physical_base if mm else None

    def current(self):
        """The task that CPU 0 is running, from the kernel's per-CPU variable."""
        base = self.read(self.symbol["__per_cpu_offset"] + self.shift)
        return self.read(self.symbol["current_task"] + self.shift + base)

    def close(self):
        self.process.kill()
