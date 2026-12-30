"""Which notes mention MapReduce in their text, and which link to the note
that explains it. Code, and everything from "Related notes", "Sources" or
"References" on, doesn't count.

  python mentions.py CONTENT      the site's content folder at 8f9993f9
"""
import re
import sys
from pathlib import Path

TARGET = "ml/recommender-systems/intro-mapreduce-spark"
content = Path(sys.argv[1])
mention, linked = [], []
for p in sorted(content.rglob("*.md*")):
    name = str(p.relative_to(content).with_suffix(""))
    if p.suffix not in (".md", ".mdx") or name in (TARGET, "ml/nlp/missing-link-discovery"):
        continue
    text = re.sub(r"^---\n.*?\n---\n", "", p.read_text(), flags=re.S)
    text = re.split(r"^## (?:Related notes|Sources|References)", text, flags=re.M)[0]
    text = re.sub(r"```.*?```", "", text, flags=re.S)
    if "MapReduce" in text:
        mention.append(name)
        if TARGET in text:
            linked.append(name)
print(len(mention), "notes mention it;", len(linked), "link to it:")
for name in mention:
    print("*" if name in linked else " ", name)
