"""Record the namespace of a directory tree (the simulated Coda volume).

Usage: python3 snapshot.py ROOT OUT.json
Each entry: relative path, type (f, d, l or o), inode, link count, symlink target.
"""
import json
import os
import sys


def snapshot(root):
    root = os.path.realpath(root)
    entries = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        for name in sorted(dirnames) + sorted(filenames):
            p = os.path.join(dirpath, name)
            st = os.lstat(p)
            if os.path.islink(p):
                kind, target = "l", os.readlink(p)
            elif os.path.isdir(p):
                kind, target = "d", None
            elif os.path.isfile(p):
                kind, target = "f", None
            else:
                kind, target = "o", None
            entries.append({"path": os.path.relpath(p, root), "type": kind,
                            "ino": st.st_ino, "nlink": st.st_nlink, "target": target})
    return {"root": root, "entries": entries}


if __name__ == "__main__":
    with open(sys.argv[2], "w") as f:
        json.dump(snapshot(sys.argv[1]), f)
