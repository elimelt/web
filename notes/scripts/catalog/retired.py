"""Where the page of a tag that no longer exists should lead.

`.notes/retired-tags.txt` has one line per old tag URL, `old-slug -> target`.
The target is a tag (`tags/linux`) or a note's id. scripts/write_redirects.py
turns the list into redirects when the site is built.
"""

from __future__ import annotations

from pathlib import Path

from .corpus import ROOT

PATH = ROOT / ".notes" / "retired-tags.txt"
HEADER = """\
# Old tag pages and where each one leads now: `old-slug -> target`, where the
# target is a tag (tags/linux) or a note. `npm run catalog -- rename-tag` and
# `retag` add lines here. Keep a line for as long as its old URL may be linked.
"""


def load(path: Path = PATH) -> dict[str, str]:
    if not path.exists():
        return {}
    result = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            old, _, target = line.partition(" -> ")
            result[old.strip()] = target.strip()
    return result


def save(mapping: dict[str, str], path: Path = PATH) -> None:
    lines = [f"{old} -> {target}" for old, target in sorted(mapping.items())]
    path.write_text(HEADER + "\n".join(lines) + "\n", encoding="utf-8")


def retire(mapping: dict[str, str], old: str, target: str) -> None:
    """Point `old` at `target`, along with anything that led to `old` before."""
    for slug, current in mapping.items():
        if current == f"tags/{old}":
            mapping[slug] = target
    mapping[old] = target


def revive(mapping: dict[str, str], live_tags: set[str]) -> None:
    """Forget old URLs whose tag exists again, since the page itself now answers."""
    for slug in live_tags & set(mapping):
        del mapping[slug]
