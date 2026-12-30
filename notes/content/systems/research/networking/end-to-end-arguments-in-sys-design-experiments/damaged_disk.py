"""Damages a file on its disk, underneath the kernel's copy in memory.

Needs root: it mounts a 16 MB ext4 image. Writes damaged_disk.json.
"""

import json
import mmap
import os
import platform
import subprocess
import tempfile
from hashlib import sha256
from pathlib import Path

import careful_copy as cc

LINE = b"mode = 0644;\n"
WRONG = b"mode = 0464;\n"


def sh(*cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout


def place(path):
    """Byte offset on the disk where the file starts."""
    row = next(r for r in sh("filefrag", "-v", path).splitlines() if r.strip().startswith("0:"))
    return int(row.split(":")[2].split("..")[0]) * 4096


def swap(image, path):
    """Exchanges two bytes of the file, on the disk only."""
    at = place(path)
    with open(image, "r+b") as disk:
        disk.seek(at)
        assert disk.read(len(LINE)) == LINE
        disk.seek(at)
        disk.write(WRONG)


def plain(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def first_line(path):
    with open(path, "rb") as f:
        return f.readline().decode().strip()


with tempfile.TemporaryDirectory() as tmp:
    image, disk, source = f"{tmp}/image", f"{tmp}/disk", f"{tmp}/source"
    os.mkdir(disk)
    Path(source).write_bytes(LINE * 1000)
    with open(image, "wb") as f:
        f.truncate(16 << 20)
    sh("mkfs.ext4", "-q", image)
    sh("mount", "-o", "loop", image, disk)
    try:
        target = f"{disk}/target"
        cc.copy(source, target)
        swap(image, target)
        # While another reader has the file mapped, the kernel keeps its copy and says nothing.
        with open(target, "rb") as f, mmap.mmap(f.fileno(), 0, prot=mmap.PROT_READ) as held:
            sum(held[::4096])
            mapped = cc.digest(target) == cc.digest(source)
        out = {"kernel": platform.release(), "source": cc.digest(source)}
        out["read back"] = {"line": first_line(target), "same": plain(target) == out["source"]}
        out["asked to forget, but mapped"] = {"line": first_line(target), "same": mapped}
        same = cc.digest(target) == out["source"]
        out["read back from the disk"] = {"line": first_line(target), "same": same}

        # The same damage in the middle of a careful copy: it has to notice and copy again.
        copies, copy = [], cc.copy

        def flaky(a, b):
            copy(a, b)
            copies.append(1)
            if len(copies) == 1:
                swap(image, b)

        cc.copy = flaky
        cc.careful_copy(source, target)
        out["careful copy"] = {"copies": len(copies), "line": first_line(target)}
    finally:
        sh("umount", disk)

print(json.dumps(out, indent=2))
Path(__file__).with_suffix(".json").write_text(json.dumps(out, indent=2) + "\n")
