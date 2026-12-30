#!/usr/bin/env python3
"""Compares walk.py with Linux on every file and hard link of the image.

    gunzip -k disk.img.gz
    sudo unshare -m python3 -I check_walk.py disk.img

Mounts the image read-only and, for each regular file, checks the inode
number and the first block against what walk.py prints.
"""
import os, re, subprocess, sys, tempfile

image = sys.argv[1]
mnt = tempfile.mkdtemp()
subprocess.run(["mount", "-o", "loop,ro,noload", image, mnt], check=True)
checked = 0
try:
    for folder, _, files in os.walk(mnt):
        for f in files:
            path = os.path.join(folder, f)
            name = path[len(mnt):]
            out = subprocess.run([sys.executable, "-I", os.path.join(os.path.dirname(os.path.abspath(__file__)), "walk.py"), image, name], capture_output=True, text=True, check=True).stdout
            inode = int(re.findall(r"is inode (\d+)", out)[-1])
            text = out.rsplit("-> ", 1)[1].rstrip("\n")
            with open(path, "rb") as real:
                want = real.read(4096).rstrip(b"\0").decode().rstrip("\n")
            assert (inode, text) == (os.stat(path).st_ino, want), name
            print("same inode and first block:", name, inode)
            checked += 1
finally:
    subprocess.run(["umount", mnt], check=True)
    os.rmdir(mnt)
assert checked == 3
