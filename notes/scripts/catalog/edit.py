"""Change a note's frontmatter without touching any other line."""

from __future__ import annotations

import re
from pathlib import Path


def frontmatter_end(lines: list[str]) -> int:
    if not lines or lines[0].strip() != "---":
        raise ValueError("no frontmatter")
    return next(i for i in range(1, len(lines)) if lines[i].strip() == "---")


def set_category(path: Path, category: str) -> None:
    """Write the category line. An empty category removes it."""
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    end = frontmatter_end(lines)
    new = [f"category: {category}\n"] if category else []
    at = next((i for i in range(1, end) if lines[i].startswith("category:")), None)
    if at is None:
        at = next((i for i in range(1, end) if lines[i].startswith("tags:")), end)
        lines[at:at] = new
    else:
        lines[at : at + 1] = new
    path.write_text("".join(lines), encoding="utf-8")


def set_tags(path: Path, tags: list[str]) -> None:
    """Write the tag list. An empty list removes the field."""
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    end = frontmatter_end(lines)
    new = ["tags:\n", *(f"  - {tag}\n" for tag in tags)] if tags else []
    at = next((i for i in range(1, end) if re.match(r"tags:", lines[i])), None)
    if at is None:
        lines[end:end] = new
    else:
        stop = at + 1
        while stop < end and re.match(r"\s+- |\s*$|- ", lines[stop]):
            stop += 1
        lines[at:stop] = new
    path.write_text("".join(lines), encoding="utf-8")
