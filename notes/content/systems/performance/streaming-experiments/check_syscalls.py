"""Check iopath's own system-call counts against strace.

For each mode, runs iopath once under `strace -f -c` and compares the calls
strace saw in the sender process with the count iopath reports. strace also
sees the calls made before and after the timed region (execve, mmap of
libraries, getrusage, the socket setup, the receiver's recv loop), so the
comparison is per call name. Expected differences: strace's read count has one
extra read (the loader reading libc), its write count one extra write (the
JSON line), and iopath's total adds open, fstat or fadvise, close, shutdown.

    python check_syscalls.py IOPATH_BINARY FILE > check_syscalls.txt
"""

import json
import os
import subprocess
import sys
import tempfile

CASES = [["read", "65536"], ["read", "4096"], ["mmap", "none"], ["send", "rw"],
         ["send", "mmapw"], ["send", "sendfile"], ["send", "splice"]]


def strace_counts(cmd):
    with tempfile.TemporaryDirectory() as d:
        out = os.path.join(d, "trace")
        # -ff writes one file per process; the sender is the first pid.
        res = subprocess.run(["strace", "-ff", "-qq", "-e", "trace=read,write,sendfile,splice,mmap,recvfrom", "-o", out] + cmd,
                             capture_output=True, text=True, check=True)
        files = sorted(os.listdir(d), key=lambda n: int(n.rsplit(".", 1)[1]))
        counts = {}
        with open(os.path.join(d, files[0])) as f:
            for line in f:
                name = line.split("(", 1)[0]
                if name and name.isidentifier():
                    counts[name] = counts.get(name, 0) + 1
        return json.loads(res.stdout.strip().splitlines()[-1]), counts


def main():
    binary, path = sys.argv[1], sys.argv[2]
    for args in CASES:
        rec, counts = strace_counts([binary, args[0], path, args[1]])
        print(f"{' '.join(args):16s} iopath={rec['syscalls']:7d} strace={json.dumps(counts, sort_keys=True)}")


if __name__ == "__main__":
    main()
