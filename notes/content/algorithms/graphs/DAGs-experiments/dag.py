"""Extract the task DAG of a Ninja build and the measured duration of each task.

    python3 -I dag.py BUILD_DIR LOG1 [LOG2 ...] > graph.json

BUILD_DIR holds the build.ninja that CMake generated. Each LOG is a copy of
.ninja_log written by one clean `ninja -j1` build. The output lists every
build statement (Ninja calls it an edge) that the default target needs, in
manifest order, which is the order in which Ninja numbers its edges, with its
rule and its duration in milliseconds in each log (0 for phony statements,
which run no command), and the dependency pairs [a, b] meaning that some
output of statement a is an input (explicit, implicit or order-only) of b.
Header dependencies that the compiler reported through depfiles are read
with `ninja -t deps` and added when the header is itself a build output.
"""

import json
import os
import re
import subprocess
import sys


def logical_lines(path):
    """Lines of a .ninja file with $-newline continuations joined."""
    with open(path) as fh:
        text = fh.read()
    text = re.sub(r"\$\n[ \t]*", "", text)
    return text.split("\n")


def split_paths(s):
    """Split a path list on unescaped spaces, undoing $ escapes."""
    out, cur, i = [], "", 0
    while i < len(s):
        c = s[i]
        if c == "$" and i + 1 < len(s):
            cur += s[i + 1]
            i += 2
            continue
        if c == " ":
            if cur:
                out.append(cur)
            cur = ""
        else:
            cur += c
        i += 1
    if cur:
        out.append(cur)
    return out


def find_unescaped(s, ch):
    i = 0
    while i < len(s):
        if s[i] == "$":
            i += 2
            continue
        if s[i] == ch:
            return i
        i += 1
    return -1


def parse(build_dir, name="build.ninja", edges=None, defaults=None):
    edges = [] if edges is None else edges
    defaults = [] if defaults is None else defaults
    for line in logical_lines(os.path.join(build_dir, name)):
        if line.startswith("include ") or line.startswith("subninja "):
            parse(build_dir, line.split(None, 1)[1].strip(), edges, defaults)
        elif line.startswith("default "):
            defaults += split_paths(line[len("default "):].strip())
        elif line.startswith("build "):
            body = line[len("build "):]
            colon = find_unescaped(body, ":")
            outs, rest = body[:colon], body[colon + 1:].strip()
            outs = split_paths(outs.replace(" | ", " ").replace("| ", " "))
            parts = rest.split(None, 1)
            rule = parts[0]
            ins = parts[1] if len(parts) > 1 else ""
            ins = ins.split(" |@ ")[0]
            order = []
            if " || " in " " + ins:
                ins, o = (" " + ins).split(" || ", 1)
                order = split_paths(o)
            implicit = []
            if " | " in " " + ins:
                ins, imp = (" " + ins).split(" | ", 1)
                implicit = split_paths(imp)
            explicit = split_paths(ins.strip())
            edges.append({"id": len(edges), "rule": rule, "outputs": outs, "inputs": explicit + implicit + order})
    return edges, defaults


def read_log(path):
    times = {}
    with open(path) as fh:
        for line in fh:
            if line.startswith("#"):
                continue
            start, end, _mtime, out = line.rstrip("\n").split("\t")[:4]
            times[out] = int(end) - int(start)
    return times


def depfile_deps(build_dir):
    text = subprocess.run(["ninja", "-C", build_dir, "-t", "deps"], capture_output=True, text=True).stdout
    deps, cur = {}, None
    for line in text.split("\n"):
        if not line.strip():
            continue
        if not line.startswith(" "):
            cur = line.split(":")[0]
            deps[cur] = []
        else:
            deps[cur].append(line.strip())
    return deps


def main():
    build_dir, logs = sys.argv[1], sys.argv[2:]
    edges, defaults = parse(build_dir)
    producer = {}
    for e in edges:
        for o in e["outputs"]:
            producer[o] = e["id"]
    # depfile dependencies on generated files
    extra = 0
    for out, ds in depfile_deps(build_dir).items():
        if out in producer:
            e = edges[producer[out]]
            for d in ds:
                rel = os.path.relpath(d, build_dir) if os.path.isabs(d) else d
                if rel in producer and rel not in e["inputs"]:
                    e["inputs"].append(rel)
                    extra += 1
    # statements the default target needs
    need, stack = set(), [producer[t] for t in defaults]
    while stack:
        i = stack.pop()
        if i in need:
            continue
        need.add(i)
        stack += [producer[x] for x in edges[i]["inputs"] if x in producer]
    keep = sorted(need)
    index = {old: new for new, old in enumerate(keep)}
    runs = [read_log(p) for p in logs]
    tasks, pairs = [], set()
    for old in keep:
        e = edges[old]
        if e["rule"] == "phony":
            durs = [0] * len(runs)
        else:
            durs = [r[e["outputs"][0]] for r in runs]
        tasks.append({"id": old, "rule": e["rule"], "output": e["outputs"][0], "ms": durs})
        for x in e["inputs"]:
            if x in producer and producer[x] in index:
                pairs.add((index[producer[x]], index[old]))
    json.dump({"build_dir": os.path.basename(os.path.abspath(build_dir)), "depfile_edges_added": extra,
               "tasks": tasks, "deps": sorted(pairs)}, sys.stdout, indent=None)


if __name__ == "__main__":
    main()
