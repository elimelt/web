"""The links that already exist between notes, as weak ground truth.

Reads every note under a content folder and writes, for the notes listed in
csls-hubs.json, the pairs joined by a link in running text: everything above a
"Related notes" heading, tables and headings included. Aliases are resolved.
Links are kept as [from, to] positions in that file's list.

  git -C .. worktree add /tmp/site 8f9993f9   # the site as it was measured
  python links.py /tmp/site/notes/content links.json
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).parent
FRONT = re.compile(r"^---\n(.*?)\n---\n", re.S)
LINK = re.compile(r"\[\[([^\]|#]+)|\]\(/([^)#\s]+)")


def site(content):
    """The text of every note, and a table from each name or alias to its note."""
    content = Path(content)
    text = {str(p.relative_to(content).with_suffix("")): p.read_text() for p in content.rglob("*.md*") if p.suffix in (".md", ".mdx")}
    names = {name.lower(): name for name in text}
    for name, t in text.items():
        front = FRONT.match(t)
        block = re.search(r"^aliases:\n((?:\s+- .*\n?)+)", front[1] + "\n", re.M) if front else None
        for alias in re.findall(r"- (.*)", block[1]) if block else []:
            names.setdefault(alias.strip().strip("\"'").strip("/").lower(), name)
    return text, names


def main(content, out):
    text, names = site(content)
    ids = json.loads((HERE / "csls-hubs.json").read_text())["ids"]
    row = {name: i for i, name in enumerate(ids)}

    links = set()
    for name in ids:
        body = re.split(r"^## Related notes", FRONT.sub("", text[name]), flags=re.M)[0]
        for wiki, path in LINK.findall(body):
            target = names.get(re.sub(r"\.mdx?$", "", (wiki or path).strip().strip("/")).lower())
            if target in row and target != name:
                links.add((row[name], row[target]))
    Path(out).write_text(json.dumps(sorted(links), separators=(",", ":")) + "\n")
    print(len(links), "links between", len(ids), "notes")


if __name__ == "__main__":
    main(*sys.argv[1:])
