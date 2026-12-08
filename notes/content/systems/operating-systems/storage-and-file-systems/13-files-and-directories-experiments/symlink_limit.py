#!/usr/bin/env python3
"""Find how many symbolic links one open() follows before ELOOP.

    python3 -I symlink_limit.py <workdir>

Builds chains l1 -> l2 -> ... -> lN -> target for N = 1..45, opens l1 (a
trailing link) and l1/f (the chain in the middle of the path), and prints
the longest chain that opens and the errno of the next one.
"""
import errno, os, shutil, sys

w = os.path.join(sys.argv[1], "chains")
shutil.rmtree(w, ignore_errors=True)
os.makedirs(os.path.join(w, "dir"))
open(os.path.join(w, "dir", "f"), "w").close()


def chain(n):
    d = os.path.join(w, f"c{n}")
    os.makedirs(d)
    for i in range(1, n + 1):
        os.symlink(f"l{i + 1}" if i < n else "../dir", os.path.join(d, f"l{i}"))
    return d


for suffix in ["", "/f"]:
    ok = []
    for n in range(1, 46):
        d = chain(n) if suffix == "" else os.path.join(w, f"c{n}")
        try:
            os.close(os.open(os.path.join(d, "l1") + suffix, os.O_PATH))
            ok.append(n)
        except OSError as e:
            first_fail = (n, errno.errorcode[e.errno])
            break
    print(f"path l1{suffix}: chains up to {max(ok)} links open; {first_fail[0]} links -> {first_fail[1]}")
shutil.rmtree(w)
