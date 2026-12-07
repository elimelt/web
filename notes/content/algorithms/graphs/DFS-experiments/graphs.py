"""Builders for the three real directed graphs used in the DFS note.

Each builder returns (names, adj) where names is a list of vertex labels and
adj[u] is the sorted list of successors of vertex u, without duplicates.

  stdlib  the import graph of CPython's standard library: one vertex per
          module or package under sysconfig's stdlib path (test packages and
          site-packages excluded), an edge a -> b when a's source contains an
          import statement (at any nesting level) that names b.
  npm     the dependency graph of the Quartz build's package-lock.json: one
          vertex per installed package path, an edge per dependency,
          optionalDependency and peerDependency, resolved with Node's
          node_modules lookup rule.
  commits the commit graph of a git repository: one vertex per commit
          reachable from a branch, an edge from each commit to each parent,
          vertices numbered in `git rev-list` order (the branch tip is 0).
  heap    the object graph of a CPython process: one vertex per object the
          cyclic garbage collector tracks after importing a fixed set of
          modules, an edge a -> b when gc.get_referents(a) contains b.
"""

import ast
import gc
import json
import os
import subprocess
import sys
import sysconfig

TEST_PARTS = {"test", "tests", "idle_test"}


def _finish(names, edges):
    adj = [sorted(set(e)) for e in edges]
    return names, adj


def stdlib_graph(root=None):
    root = root or sysconfig.get_paths()["stdlib"]
    mods = {}
    for dirpath, dirnames, filenames in os.walk(root):
        rel = os.path.relpath(dirpath, root)
        parts = [] if rel == "." else rel.split(os.sep)
        if parts and (parts[0] in ("site-packages", "dist-packages", "__pycache__") or "-" in parts[0]):
            dirnames[:] = []
            continue
        if any(p in TEST_PARTS or p == "__pycache__" for p in parts):
            dirnames[:] = []
            continue
        if parts and "__init__.py" not in filenames:
            dirnames[:] = []
            continue
        for fn in filenames:
            if not fn.endswith(".py"):
                continue
            stem = fn[:-3]
            if stem in TEST_PARTS or stem.startswith("test_"):
                continue
            name = ".".join(parts) if stem == "__init__" else ".".join(parts + [stem])
            if not name or "-" in name:
                continue
            mods[name] = (os.path.join(dirpath, fn), stem == "__init__")
    names = sorted(mods)
    index = {n: i for i, n in enumerate(names)}
    edges = [[] for _ in names]

    def target(name):
        # the longest prefix of a dotted name that is a module in the graph
        while name:
            if name in index:
                return index[name]
            name = name.rpartition(".")[0]
        return None

    for name in names:
        path, is_pkg = mods[name]
        with open(path, "rb") as fh:
            try:
                tree = ast.parse(fh.read(), path)
            except SyntaxError:
                continue
        package = name if is_pkg else name.rpartition(".")[0]
        u = index[name]
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for a in node.names:
                    t = target(a.name)
                    if t is not None:
                        edges[u].append(t)
            elif isinstance(node, ast.ImportFrom):
                if node.level:
                    base = package.split(".") if package else []
                    base = base[: len(base) - (node.level - 1)] if node.level > 1 else base
                    mod = ".".join(base + ([node.module] if node.module else []))
                else:
                    mod = node.module or ""
                for a in node.names:
                    full = f"{mod}.{a.name}" if mod else a.name
                    t = index.get(full)
                    if t is None:
                        t = target(mod)
                    if t is not None:
                        edges[u].append(t)
    # "from . import x" in a package's __init__, with x an attribute rather
    # than a submodule, resolves to the package itself; drop those self loops
    edges = [[v for v in e if v != u] for u, e in enumerate(edges)]
    return _finish(names, edges)


def npm_graph(lockfile):
    with open(lockfile) as fh:
        pkgs = json.load(fh)["packages"]
    names = sorted(p for p in pkgs if p)  # "" is the root project
    index = {n: i for i, n in enumerate(names)}
    edges = [[] for _ in names]

    def resolve(frm, dep):
        # Node's rule: look in frm/node_modules, then each ancestor's node_modules
        base = frm
        while True:
            cand = f"{base}/node_modules/{dep}" if base else f"node_modules/{dep}"
            if cand in index:
                return index[cand]
            if not base:
                return None
            cut = base.rfind("/node_modules/")
            base = base[:cut] if cut >= 0 else ""

    for n in names:
        meta = pkgs[n]
        for field in ("dependencies", "optionalDependencies", "peerDependencies"):
            for dep in meta.get(field, {}):
                t = resolve(n, dep)
                if t is not None:
                    edges[index[n]].append(t)
    return _finish(names, edges)


HEAP_IMPORTS = ["json", "email.parser", "http.client", "asyncio", "unittest", "argparse",
                "decimal", "xml.dom.minidom", "logging.handlers", "sqlite3", "csv", "dataclasses"]


def heap_graph():
    for m in HEAP_IMPORTS:
        __import__(m)
    gc.collect()
    objs = gc.get_objects()
    index = {id(o): i for i, o in enumerate(objs)}
    edges = [[index[id(r)] for r in gc.get_referents(o) if id(r) in index] for o in objs]
    names = [type(o).__name__ for o in objs]
    del objs
    return _finish(names, edges)


def commit_graph(repo, branch="main"):
    out = subprocess.run(["git", "-C", repo, "rev-list", "--parents", branch],
                         check=True, capture_output=True, text=True).stdout.split("\n")
    rows = [line.split() for line in out if line]
    names = [r[0] for r in rows]
    index = {n: i for i, n in enumerate(names)}
    edges = [[index[p] for p in r[1:] if p in index] for r in rows]
    return names, [sorted(set(e)) for e in edges]  # parents keep rev-list order


def build(kind, arg=None):
    if kind == "stdlib":
        return stdlib_graph()
    if kind == "npm":
        return npm_graph(arg)
    if kind == "commits":
        return commit_graph(arg)
    if kind == "heap":
        return heap_graph()
    raise ValueError(kind)


if __name__ == "__main__":
    # python3 -I graphs.py KIND [LOCKFILE|REPO] OUT.json
    # The heap graph is built in this fresh process, after importing only
    # HEAP_IMPORTS, so its size does not depend on the benchmark harness.
    kind, *rest = sys.argv[1:]
    arg = rest[0] if len(rest) == 2 else None
    names, adj = build(kind, arg)
    with open(rest[-1], "w") as fh:
        json.dump({"kind": kind, "python": sys.version.split()[0], "names": names, "adj": adj}, fh)
    print(kind, len(adj), sum(map(len, adj)))
