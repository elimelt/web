#!/usr/bin/env python3
"""codesize.py VMLINUX...: bytes of code in a kernel, summed over its functions.

The size of .text isn't used: with SRSO mitigation on, the linker leaves two
gaps of about 1 MB in it. Padding in front of functions (__pfx_*) is left out.
"""
import subprocess
import sys


def functions(vmlinux):
    out = subprocess.run(["nm", "-S", "--defined-only", vmlinux], capture_output=True, text=True, check=True).stdout
    sizes = {}
    for line in out.splitlines():
        f = line.split()
        if len(f) == 4 and f[2] in "tT" and not f[3].startswith("__pfx_"):
            sizes[f[0]] = max(int(f[1], 16), sizes.get(f[0], 0))  # aliases share an address
    return sizes


if __name__ == "__main__":
    for path in sys.argv[1:]:
        s = functions(path)
        print(f"code {sum(s.values())} bytes in {len(s)} functions")
