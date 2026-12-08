"""Pack the recorded py-spy profiles (folded stacks) into the figure's data file.

    python pack.py PROFILE_DIR OUT.json

Layout: frames[i] = [name, file:line]; nodes[k] = [parent, frame] (a call-tree trie shared by
every profile; node 0 is the root, [-1, -1]; parents precede children); profiles["<rate>"][run] = flat list
[node, count, node, count, ...] of samples whose stack ends at that node.
"""
import json
import pathlib
import re
import sys

NAME = re.compile(r"^(.*) \((.*):(\d+)\)$")


def main():
    d, out = pathlib.Path(sys.argv[1]), sys.argv[2]
    frames, fidx = [], {}
    nodes, nidx = [[-1, -1]], {}
    profiles = {}
    for p in sorted(d.glob("r*_*.txt"), key=lambda p: (int(p.stem[1:].split("_")[0]), int(p.stem.split("_")[1]))):
        rate, run = p.stem[1:].split("_")
        counts = {}
        for line in p.read_text().splitlines():
            stack, n = line.rsplit(" ", 1)
            cur = 0
            for f in stack.split(";"):
                m = NAME.match(f)
                name, loc = (m.group(1), f"{pathlib.PurePosixPath(m.group(2)).name}:{m.group(3)}") if m else (f, "")
                key = (name, loc)
                if key not in fidx:
                    fidx[key] = len(frames)
                    frames.append([name, loc])
                k = (cur, fidx[key])
                if k not in nidx:
                    nidx[k] = len(nodes)
                    nodes.append([cur, fidx[key]])
                cur = nidx[k]
            counts[cur] = counts.get(cur, 0) + int(n)
        flat = []
        for node in sorted(counts):
            flat += [node, counts[node]]
        profiles.setdefault(rate, []).append(flat)
    data = {
        "workload": "Python-Markdown 3.11.4 rendering 203 .md files (1,630,605 bytes) 8 times, CPython 3.13",
        "profiler": "py-spy 0.4.4 record -F -f raw",
        "frames": frames,
        "nodes": nodes,
        "profiles": profiles,
    }
    s = json.dumps(data, separators=(",", ":"))
    pathlib.Path(out).write_text(s + "\n")
    print(f"frames={len(frames)} nodes={len(nodes)} bytes={len(s)}")


if __name__ == "__main__":
    main()
