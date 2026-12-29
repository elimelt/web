"""Cuts recording 1 at 1000 Hz out of profiles.json for the note's first figure.

    python case.py     # from this directory; writes case.json and case_fixtures.json

case.json: frames[i] = [name, file:line]; nodes = [id, parent, frame, own samples],
with the ids of profiles.json, parents before children.
case_fixtures.json is counted from the raw py-spy text instead (profiles.tar.gz):
for each function, its own samples and the samples whose stack holds it anywhere;
and, for a few searches, the samples whose stack holds a matching name.
"""
import json
import tarfile

d = json.load(open("profiles.json"))
flat = d["profiles"]["1000"][0]
own = [0] * len(d["nodes"])
for i in range(0, len(flat), 2):
    own[flat[i]] += flat[i + 1]
total = own[:]
for i in range(len(own) - 1, 0, -1):
    total[d["nodes"][i][0]] += total[i]
used, frames = {}, []
nodes = []
for i, (parent, frame) in enumerate(d["nodes"]):
    if i and total[i]:
        if frame not in used:
            used[frame] = len(frames)
            frames.append(d["frames"][frame])
        nodes.append([i, parent, used[frame], own[i]])
with open("case.json", "w") as f:
    json.dump({"frames": frames, "nodes": nodes}, f, separators=(",", ":"))

with tarfile.open("profiles.tar.gz") as tar:
    raw = tar.extractfile("profiles/r1000_1.txt").read().decode().splitlines()
functions, samples = {}, 0
SEARCHES = ["bracket", "InlineProcessor", "serialize", "no such name"]
found = dict.fromkeys(SEARCHES, 0)
for line in raw:
    stack, n = line.rsplit(" ", 1)
    n = int(n)
    samples += n
    names = []
    for frame in stack.split(";"):
        name, _, place = frame.rpartition(" (")
        if place[:-1].rpartition(":")[2].isdigit():
            names.append(f"{name}|{place[:-1].rsplit('/', 1)[-1]}")
        else:
            names.append(f"{frame}|")
    for name in set(names):
        functions.setdefault(name, [0, 0])[1] += n
    functions[names[-1]][0] += n
    for q in SEARCHES:
        found[q] += n * any(q.lower() in x.split("|")[0].lower() for x in names)
with open("case_fixtures.json", "w") as f:
    json.dump({"samples": samples, "functions": functions, "search": found}, f, separators=(",", ":"))
print(samples, "samples,", len(functions), "functions,", sum(1 for o, _ in functions.values() if o), "with own time")
