"""Is a bad version anywhere in this repository? Reads every npm lockfile.

usage: python affected.py name version [version ...]
"""
import json
import pathlib
import subprocess
import sys
import time


def find(root, name, bad):
    files = subprocess.run(
        ["git", "-C", root, "ls-files", "*package-lock.json"],
        capture_output=True, text=True, check=True).stdout.split()
    for file in files:
        lock = json.loads((pathlib.Path(root) / file).read_text())
        found = {e["version"] for path, e in lock["packages"].items()
                 if path.split("node_modules/")[-1] == name}
        yield file, len(lock["packages"]) - 1, sorted(found), found & bad


if __name__ == "__main__":
    root = subprocess.run(["git", "rev-parse", "--show-toplevel"],
                          capture_output=True, text=True).stdout.strip()
    start = time.perf_counter()
    rows = list(find(root, sys.argv[1], set(sys.argv[2:])))
    took = time.perf_counter() - start
    print(f"{sys.argv[1]}, looking for {' and '.join(sys.argv[2:])}")
    for file, entries, found, hit in rows:
        print(f"{file:<45}{entries:>5} entries  "
              f"{'AFFECTED ' if hit else ''}{', '.join(found) or 'none'}")
    print(f"{len(rows)} lockfiles, "
          f"{sum(r[1] for r in rows)} entries, {took * 1000:.0f} ms")
