"""python3 board-runs.py CONSOLE... > board-runs.jsonl: one line for each run of board.c in a guest.
before: [free, movable, stuck] pages of every 2 MB block, low address first. Parked pages count as free.
empty_after: blocks with nothing left in them; huge_after: those of them that are one free block for the kernel."""
import json
import re
import sys

for path in sys.argv[1:]:
    text = open(path, errors="replace").read()
    kernel = re.search(r"(6\.18\.\d+|7\.4\.\d+)$", text, re.M)[1]
    for run in re.split(r"\nrun ", text)[1:]:
        def blocks(title):
            line = re.search(title + r"((?: \d+(?:/\d+){4})+)", run)
            return [list(map(int, b.split("/"))) for b in line[1].split()] if line else None
        before, after = blocks("BEFORE"), blocks("AFTER")
        if not before or not after:
            continue
        head = re.match(r"(\d+) of (\d+) pins=(\S+) seed=(\d+)( even)?: pages \d+ own-blocks (\d+) pins (\d+)", run)
        print(json.dumps({
            "kernel": kernel, "kept": f"{head[1]}/{head[2]}", "where": head[3], "seed": int(head[4]), "regular": bool(head[5]),
            "blocks": int(head[6]), "pins": int(head[7]), "moved": int(re.search(r"moved (\d+)", run)[1]),
            "huge_before": sum(b[0] == 512 for b in before), "huge_after": sum(b[0] == 512 for b in after),
            "empty_after": sum(b[0] + b[4] == 512 for b in after),
            "before": [[b[0] + b[4], b[1], b[2] + b[3]] for b in before]}, separators=(",", ":")))
