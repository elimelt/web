"""Copies a file and checks it from disk to disk."""

import os
import shutil
import sys
from hashlib import sha256


def digest(path):
    h = sha256()
    with open(path, "rb") as f:
        # Drop the kernel's copy in memory.
        os.posix_fadvise(
            f.fileno(), 0, 0,
            os.POSIX_FADV_DONTNEED,
        )
        while block := f.read(1 << 20):
            h.update(block)
    return h.hexdigest()


def copy(source, target):
    shutil.copyfile(source, target)
    # Unwritten pages can't be dropped.
    with open(target, "rb") as f:
        os.fsync(f.fileno())


def careful_copy(source, target, tries=3):
    wanted = digest(source)
    for _ in range(tries):
        copy(source, target)
        if digest(target) == wanted:
            return
    raise OSError(f"{target} differs")


if __name__ == "__main__":
    careful_copy(sys.argv[1], sys.argv[2])
