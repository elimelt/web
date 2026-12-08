"""Independent reference for the flame-graph figure's tests.

    python figure_reference.py     # from this directory; writes figure_fixtures.json

Reads the raw py-spy output (profiles.tar.gz: folded stacks, one file per recording),
checks that profiles.json (the figure's packed data, written by pack.py) decodes to
exactly the same stacks and counts, and then computes from the raw folded lines:
  - per profile, the sample count;
  - for every call path holding at least 1% of a profile's samples: its inclusive
    and self counts, and its left edge in a flame graph with siblings in name order,
    counted as the number of samples whose stack, cut to that path's depth, sorts
    before the path;
  - for a few search terms, the number of samples whose stack contains a matching frame.
Nothing here shares code with the TypeScript model.
"""
import io
import json
import re
import tarfile

NAME = re.compile(r"^(.*) \((.*):(\d+)\)$")
QUERIES = ["bracket", "InlineProcessor", "importlib", "serialize", "zzz-no-match"]


def frame_key(raw):
    m = NAME.match(raw)
    if not m:
        return (raw, "")
    return (m.group(1), f"{m.group(2).rsplit('/', 1)[-1]}:{m.group(3)}")


def read_raw():
    out = {}
    with tarfile.open("profiles.tar.gz") as tar:
        for member in tar.getmembers():
            name = member.name.rsplit("/", 1)[-1]
            if not (name.startswith("r") and name.endswith(".txt")):
                continue
            rate, run = name[1:-4].split("_")
            lines = io.TextIOWrapper(tar.extractfile(member), encoding="utf-8").read().splitlines()
            stacks = {}
            for line in lines:
                stack, n = line.rsplit(" ", 1)
                key = tuple(frame_key(f) for f in stack.split(";"))
                stacks[key] = stacks.get(key, 0) + int(n)
            out[(rate, int(run) - 1)] = stacks
    return out


def unpack(packed):
    frames = [tuple(f) for f in packed["frames"]]
    nodes = packed["nodes"]
    paths = [()]
    for parent, frame in nodes[1:]:
        paths.append(paths[parent] + (frames[frame],))
    out = {}
    for rate, runs in packed["profiles"].items():
        for run, flat in enumerate(runs):
            stacks = {}
            for i in range(0, len(flat), 2):
                stacks[paths[flat[i]]] = stacks.get(paths[flat[i]], 0) + flat[i + 1]
            out[(rate, run)] = stacks
    return out, paths


def main():
    raw = read_raw()
    packed = json.load(open("profiles.json"))
    decoded, paths = unpack(packed)
    assert decoded == raw, "profiles.json does not match the raw py-spy output"
    node_of = {p: i for i, p in enumerate(paths)}
    fixtures = {"profiles": {}}
    for (rate, run), stacks in sorted(raw.items(), key=lambda kv: (int(kv[0][0]), kv[0][1])):
        total = sum(stacks.values())
        inc = {}
        for st, n in stacks.items():
            for d in range(1, len(st) + 1):
                inc[st[:d]] = inc.get(st[:d], 0) + n
        rows = []
        for path, n in inc.items():
            if n < 0.01 * total:
                continue
            d = len(path)
            # left edge: samples whose stack cut to depth d (or shorter) sorts before path,
            # comparing frame by frame on (name, location)
            before = sum(m for st, m in stacks.items() if st[:d] < path and st[:d] != path[: len(st[:d])])
            rows.append({"node": node_of[path], "inclusive": n, "self": stacks.get(path, 0), "left": before})
        rows.sort(key=lambda r: r["node"])
        searches = {}
        for q in QUERIES:
            ql = q.lower()
            searches[q] = sum(n for st, n in stacks.items() if any(ql in name.lower() for name, _ in st))
        fixtures["profiles"][f"{rate}/{run}"] = {"samples": total, "paths": rows, "search": searches}
    with open("figure_fixtures.json", "w") as f:
        json.dump(fixtures, f, separators=(",", ":"))
        f.write("\n")
    print(f"wrote {len(fixtures['profiles'])} profiles")


if __name__ == "__main__":
    main()
