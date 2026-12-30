"""Checks flame.py, the listing in the note, on all fifteen recordings.

    python test_flame.py     # from this directory

Box widths are compared with figure_fixtures.json, which figure_reference.py
computed from the same recordings with other code; own time with a plain
count of line endings.
"""
import json
import tarfile

from flame import box_widths, own_time

packed = json.load(open("profiles.json"))
fixtures = json.load(open("figure_fixtures.json"))["profiles"]


def key(frame):
    name, _, place = frame.rpartition(" (")
    if place[:-1].rpartition(":")[2].isdigit():
        return name, place[:-1].rsplit("/", 1)[-1]
    return frame, ""


paths = [()]
for parent, frame in packed["nodes"][1:]:
    paths.append(paths[parent] + (tuple(packed["frames"][frame]),))

checked = 0
with tarfile.open("profiles.tar.gz") as tar:
    for name, want in fixtures.items():
        rate, run = name.split("/")
        raw = tar.extractfile(f"profiles/r{rate}_{int(run) + 1}.txt").read().decode()
        lines = raw.splitlines()
        width = {}
        for path, n in box_widths(lines).items():
            k = tuple(key(f) for f in path)
            width[k] = width.get(k, 0) + n
        for box in want["paths"]:
            assert width[paths[box["node"]]] == box["inclusive"], (name, box)
            checked += 1
        own = own_time(lines)
        assert sum(own.values()) == want["samples"]
        rows = [l.rpartition(" ") for l in lines]
        for f, n in own.items():
            assert n == sum(int(c) for s, _, c in rows if (";" + s).endswith(";" + f)), (name, f)
print(f"{checked} boxes and the own times of 15 recordings agree")
