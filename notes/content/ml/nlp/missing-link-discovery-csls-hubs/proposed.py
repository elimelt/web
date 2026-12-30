"""The pairs of notes that were first linked because the program proposed them.

Commit be1e78a4 of 31 July 2026 put the program's accepted proposals into the
notes, as links in lists and in sentences. This reads the links it added and
writes their pairs, named as the notes are now, as positions in csls-hubs.json's
list. Links that came from the program later aren't marked anywhere, so the
result is a lower bound.

  git show --format= -U0 be1e78a4 -- notes/content > batch.diff
  python proposed.py /tmp/site/notes/content batch.diff proposed.json
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

from links import HERE, site


def main(content, diff, out):
    names = site(content)[1]
    ids = json.loads((HERE / "csls-hubs.json").read_text())["ids"]
    row = {name: i for i, name in enumerate(ids)}
    pairs, note, gone = set(), None, Counter()
    for line in Path(diff).read_text().splitlines():
        if line.startswith("+++ "):
            note, gone = re.sub(r"^\+\+\+ b/notes/content/|\.mdx?$", "", line), Counter()
        elif line.startswith("-") and not line.startswith("--- "):
            gone.update(re.findall(r"\[\[([^\]|#]+)", line))
        elif line.startswith("+"):
            for target in re.findall(r"\[\[([^\]|#]+)", line):
                if gone[target]:  # it stood in the old line too
                    gone[target] -= 1
                    continue
                a, b = (row.get(names.get(x.strip().strip("/").lower())) for x in (note, target))
                if a is not None and b is not None and a != b:
                    pairs.add((min(a, b), max(a, b)))
    Path(out).write_text(json.dumps(sorted(pairs), separators=(",", ":")) + "\n")
    print(len(pairs), "pairs")


if __name__ == "__main__":
    main(*sys.argv[1:])
