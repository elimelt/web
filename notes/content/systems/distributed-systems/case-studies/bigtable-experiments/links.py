"""Every external link in the site's notes, as cells of a small Webtable.

One row per page linked to, named the way the Bigtable paper names web pages
(host reversed, then the path), one column anchor:<note> per note that links
to it, holding the words of the link. The cell's time is the note's date.

  python links.py <notes/content> > webtable.tsv
  python links.py --pack webtable.tsv > <figures>/webtable/cells.json

The notes change; webtable.tsv is the snapshot of 29 December 2026.
"""

import json
import pathlib
import re
import sys
from urllib.parse import urlsplit

LINK = re.compile(r"(?<!!)\[([^\[\]]{1,200})\]\((https?://[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)\)")


def row_name(url: str) -> str:
    u = urlsplit(url)
    host = ".".join(reversed(u.hostname.split(".")))
    return host + (u.path or "/") + (f"?{u.query}" if u.query else "")


def collect(root: pathlib.Path):
    cells = {}
    for path in sorted(root.rglob("*.md*")):
        text = path.read_text(errors="replace")
        if "-experiments" in str(path) or not text.startswith("---"):
            continue
        front, _, body = text[3:].partition("\n---")
        day = re.search(r"^date:\s*(\S+)", front, re.M)
        note = path.relative_to(root).with_suffix("").as_posix()
        body = re.sub(r"^```.*?^```", "", body, flags=re.S | re.M)
        for m in LINK.finditer(body):
            words = " ".join(re.sub(r"[`*_]", "", m[1]).split())
            # A note that links to a page twice keeps its first words.
            cells.setdefault((row_name(m[2]), note), (words, day[1] if day else "2026-12-29"))
    return sorted((row, note, *rest) for (row, note), rest in cells.items())


def pack(lines):
    """Front-coded: each row name drops what it shares with the one before."""
    cells = [line.rstrip("\n").split("\t") for line in lines]
    notes = sorted({(c[3], c[1]) for c in cells})  # in order of arrival
    number = {name: i for i, (_, name) in enumerate(notes)}
    out, last = [], ""
    for row, note, words, _ in cells:
        n = 0
        while n < min(len(row), len(last)) and row[n] == last[n]:
            n += 1
        out.append(f"{n}\t{row[n:]}\t{number[note]}\t{words}")
        last = row
    return {"notes": [f"{day} {name}" for day, name in notes], "cells": "\n".join(out)}


if __name__ == "__main__":
    if sys.argv[1] == "--pack":
        json.dump(pack(open(sys.argv[2], encoding="utf-8")), sys.stdout, ensure_ascii=False)
    else:
        for c in collect(pathlib.Path(sys.argv[1])):
            print("\t".join(c))
