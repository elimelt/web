#!/usr/bin/env python3
"""Writes the figure's copy of the disk: every run of bytes that isn't zero.

    gunzip -k disk.img.gz
    python3 -I export_blocks.py disk.img > ../../../../../src/figures/.../disk-walk/disk.json

Each entry is [byte offset, bytes in hex, times the bytes repeat].
"""
import json, re, sys

disk = open(sys.argv[1], "rb").read()
runs = []
# Runs may contain up to seven zeros, so a structure's bytes stay together.
for m in re.finditer(rb"[^\0]+(?:\0{1,7}[^\0]+)*", disk):
    at, b = m.start(), m.group()
    while b:
        same = len(b) - len(b.lstrip(b[:1]))
        if same >= 16:
            runs.append([at, b[:1].hex(), same])
            at, b = at + same, b[same:]
            continue
        big = re.search(rb"(.)\1{15,}", b, re.S)
        cut = big.start() if big else len(b)
        runs.append([at, b[:cut].hex(), 1])
        at, b = at + cut, b[cut:]
json.dump({"size": len(disk), "runs": runs}, sys.stdout, separators=(",", ":"))
