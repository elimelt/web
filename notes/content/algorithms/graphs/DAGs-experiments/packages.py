"""The dependency DAG of a PyPI package as pip resolves it on this machine.

    pip install --dry-run --ignore-installed --report report.json httpx
    python3 -I packages.py report.json > httpx-deps.json

Every package pip would install is a vertex. Each Requires-Dist entry whose
environment marker holds for this interpreter, and whose target is in the
install set, gives an edge from the dependency to the dependent. Needs the
`packaging` library.
"""

import json
import sys

from packaging.requirements import Requirement
from packaging.utils import canonicalize_name as cn

rep = json.load(open(sys.argv[1]))
inst = {cn(i["metadata"]["name"]): i for i in rep["install"]}
root = next(cn(i["metadata"]["name"]) for i in rep["install"] if i.get("requested"))
names = sorted(inst)
edges = set()
for n, i in inst.items():
    for s in i["metadata"].get("requires_dist") or []:
        r = Requirement(s)
        if (r.marker is None or r.marker.evaluate({"extra": ""})) and cn(r.name) in inst:
            edges.add((names.index(cn(r.name)), names.index(n)))
json.dump({"root": root, "pip": rep["pip_version"], "python": rep["environment"]["python_full_version"],
           "names": names, "versions": {n: inst[n]["metadata"]["version"] for n in names},
           "edges": sorted(edges)}, sys.stdout, indent=1)
print()
