"""Excerpts of other projects' source code, for <Excerpt> in a note.

    python3 scripts/excerpts.py write content/<note>-code [--from DIR]
    python3 scripts/excerpts.py check content/<note>-code [--from DIR]

A folder's `excerpts.txt` says which lines of which release are shown, and what
is folded or left out. `write` reads the source and writes one marked file per
excerpt; `check` reads the source again and compares. The source comes from
GitHub at the tag, or from DIR/<repository>-<tag>/ when there is a checkout.

    [tcp-receive.c] torvalds/linux v6.18 net/ipv4/tcp_input.c GPL-2.0-or-later
    7008-7124
    fold 7010-7026 finish the handshake
    cut 7077-7106 orphaned sockets
    drop 7031-7034
    drop 7038-7038 debug output

A fold's lines are in the page, closed. A cut's lines are not; its label links
to them. Dropped lines leave no mark where they were: they are comments and
blank lines, or what the words after them say, and the foot of the listing says
what was left out. Several ranges may follow each other. Nothing else about the code
changes, except that a range loses the indent that all its lines share.
"""

import re
import sys
import urllib.request
from pathlib import Path

HEAD = re.compile(r"\[(\S+)\] (\S+/\S+) (\S+) (\S+) (\S+)$")
RANGE = re.compile(r"(\d+)-(\d+)$")
PART = re.compile(r"(?:(fold|cut) (\d+)-(\d+) (.+)|(drop) (\d+)-(\d+)(?: (.+))?)$")


def parse(text):
    excerpts = []
    for number, line in enumerate(text.splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if m := HEAD.match(line):
            excerpts.append({"name": m[1], "repo": m[2], "tag": m[3], "path": m[4], "license": m[5], "ranges": []})
        elif (m := RANGE.match(line)) and excerpts:
            excerpts[-1]["ranges"].append({"from": int(m[1]), "to": int(m[2]), "parts": []})
        elif (m := PART.match(line)) and excerpts and excerpts[-1]["ranges"]:
            kind, a, b, label = m.groups()[:4] if m[1] else m.groups()[4:]
            a, b, r = int(a), int(b), excerpts[-1]["ranges"][-1]
            after = r["parts"][-1]["to"] if r["parts"] else r["from"] - 1
            if not after < a <= b <= r["to"]:
                sys.exit(f"excerpts.txt:{number}: {a}-{b} is out of order or outside {r['from']}-{r['to']}")
            r["parts"].append({"kind": kind, "from": a, "to": b, "label": label or "comments"})
        else:
            sys.exit(f"excerpts.txt:{number}: can't read this line")
    return excerpts


def source(e, local, seen={}):
    key = (e["repo"], e["tag"], e["path"])
    if key not in seen:
        here = local and Path(local, e["repo"].split("/")[1] + "-" + e["tag"].replace("/", "_"), e["path"])
        if here and here.is_file():
            data = here.read_bytes()
        else:
            with urllib.request.urlopen("https://raw.githubusercontent.com/{}/{}/{}".format(*key), timeout=30) as r:
                data = r.read()
        seen[key] = data.decode("utf-8", "replace").split("\n")
    return seen[key]


def comments(lines):
    """Whether whole lines of C, C++, Go or Rust are comments or blank."""
    text = re.sub(r"/\*.*?\*/", "", "\n".join(lines), flags=re.S)
    return not re.sub(r"^\s*//.*$", "", text, flags=re.M).strip()


def render(e, lines):
    out = [f"//@ from {e['repo']} {e['tag']} {e['path']} {e['license']}"]
    for r in e["ranges"]:
        body = lines[r["from"] - 1 : r["to"]]
        used = [l for l in body if l.strip()]
        lead = re.match(r"[ \t]*", used[0])[0]
        while not all(l.startswith(lead) for l in used):
            lead = lead[:-1]
        at = lambda a, b: [l[len(lead):].rstrip() for l in lines[a - 1 : b]]
        out.append(f"//@ lines {r['from']}-{r['to']}")
        n = r["from"]
        for p in r["parts"]:
            # A blank line at the edge of a fold belongs outside it.
            while p["kind"] == "fold" and not lines[p["from"] - 1].strip():
                p["from"] += 1
            tail = p["to"]
            while p["kind"] == "fold" and not lines[tail - 1].strip():
                tail -= 1
            out += at(n, p["from"] - 1)
            out.append(f"//@ {p['kind']} {p['from']}-{p['to']} {p['label']}")
            if p["kind"] == "drop" and p["label"] == "comments" and not comments(lines[p["from"] - 1 : p["to"]]):
                sys.exit(f"{e['name']}: lines {p['from']}-{p['to']} hold more than comments")
            if p["kind"] == "fold":
                out += at(p["from"], p["to"]) + ["//@ end"]
            n = p["to"] + 1
        out += at(n, r["to"])
    return "\n".join(out) + "\n"


def main():
    args = sys.argv[1:]
    local = None
    if "--from" in args:
        i = args.index("--from")
        local = args[i + 1]
        del args[i : i + 2]
    if len(args) < 2 or args[0] not in ("write", "check"):
        sys.exit(__doc__)
    bad = 0
    for folder in map(Path, args[1:]):
        for e in parse((folder / "excerpts.txt").read_text()):
            text = render(e, source(e, local))
            to = folder / e["name"]
            if args[0] == "write":
                to.write_text(text)
            elif not to.is_file() or to.read_text() != text:
                bad += 1
                print(f"{to} differs from {e['repo']} {e['tag']} {e['path']}")
            else:
                print(f"{to} matches")
    sys.exit(1 if bad else 0)


main()
