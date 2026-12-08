"""Builds the two real-text inputs used by the benchmarks.

code:  the 155 top-level modules of the installed CPython 3.13 standard
       library (/usr/lib/python3.13/*.py), concatenated in sorted order.
prose: the license texts shipped by Ubuntu in /usr/share/common-licenses,
       concatenated in sorted order, symbolic links skipped
       (English prose).

Both are read as bytes and decoded as Latin-1 so every byte is one character.
"""
import glob
import os
import hashlib


def _cat(paths):
    return b"".join(open(p, "rb").read() for p in sorted(paths))


def load(name):
    if name == "code":
        data = _cat(glob.glob("/usr/lib/python3.13/*.py"))
    elif name == "prose":
        data = _cat(p for p in glob.glob("/usr/share/common-licenses/*") if not os.path.islink(p))
    else:
        raise ValueError(name)
    return data.decode("latin-1")


def describe(name):
    text = load(name)
    return {"name": name, "chars": len(text), "distinct": len(set(text)),
            "sha256": hashlib.sha256(text.encode("latin-1")).hexdigest()}


if __name__ == "__main__":
    for n in ("code", "prose"):
        print(describe(n))
