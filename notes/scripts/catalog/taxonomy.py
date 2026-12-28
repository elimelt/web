"""Read `.notes/taxonomy.yml`, the list of categories and tags a note may use."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from .corpus import ROOT

PATH = ROOT / ".notes" / "taxonomy.yml"
SLUG = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")


@dataclass(frozen=True)
class Entry:
    covers: str
    growing: str = ""  # why a tag may have too few notes for now


@dataclass(frozen=True)
class Taxonomy:
    categories: dict[str, Entry]
    tags: dict[str, Entry]


def load(path: Path = PATH) -> Taxonomy:
    """Parse the file's fixed shape. The site build has no YAML library to rely on."""
    sections: dict[str, dict[str, dict[str, str]]] = {"categories": {}, "tags": {}}
    section: dict[str, dict[str, str]] | None = None
    entry: dict[str, str] | None = None
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if match := re.fullmatch(r"(\w+):", line):
            section = sections.get(match[1])
        elif section is not None and (match := re.fullmatch(r"  (\S[^:]*):", line)):
            if match[1] in section:
                raise SystemExit(f"{path.name}:{number}: {match[1]!r} is listed twice")
            entry = section[match[1]] = {}
        elif entry is not None and (match := re.fullmatch(r"    (covers|growing): (.+)", line)):
            entry[match[1]] = match[2].strip()
        else:
            raise SystemExit(f"{path.name}:{number}: cannot read {line!r}")
    for name, entries in sections.items():
        for key, fields in entries.items():
            if "covers" not in fields:
                raise SystemExit(f"{path.name}: {name} entry {key!r} needs a `covers` line")
            if name == "tags" and not SLUG.fullmatch(key):
                raise SystemExit(f"{path.name}: tag {key!r} must be lowercase words joined by hyphens")
    return Taxonomy(
        {key: Entry(**fields) for key, fields in sections["categories"].items()},
        {key: Entry(**fields) for key, fields in sections["tags"].items()},
    )
