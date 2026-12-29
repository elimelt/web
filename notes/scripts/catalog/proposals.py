"""Recorded decisions on where links belong, and the edit that carries them out.

`.notes/link-proposals.jsonl` has one decision per line:

  note    id of the note to change
  do      weave   move a link from the list at the end into the text
          add     add a link the note lacks
          drop    remove a link from the list at the end
          unlink  remove a link from the text
  target  id of the note that the link reaches
  why     what a reader gets from the link at that point, or why it goes
  at      weave and add: the exact text that receives the link
  anchor  weave and add: the words of `at` that become the link
  to      optional: a replacement for `at`, when the sentence needs rewording

Whether a decision is carried out is read from the note, never stored, so a
rewrite that places the link in new words needs no change here.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from pathlib import Path

from .corpus import HEADING, LIST_ITEM, LIST_SECTION, ROOT, WIKILINK, Corpus, Note

PATH = ROOT / ".notes" / "link-proposals.jsonl"
KINDS = ("weave", "add", "drop", "unlink")


@dataclass(frozen=True)
class Proposal:
    note: str
    do: str
    target: str
    why: str
    at: str = ""
    anchor: str = ""
    to: str = ""

    @property
    def places_link(self) -> bool:
        return self.do in {"weave", "add"}


def load(path: Path = PATH) -> list[Proposal]:
    if not path.exists():
        return []
    result = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            result.append(Proposal(**json.loads(line)))
        except (TypeError, ValueError) as error:
            raise SystemExit(f"{path.name}:{number}: {error}") from error
    return result


def save(items: Iterable[Proposal], path: Path = PATH) -> None:
    lines = []
    for item in sorted(items, key=lambda p: (p.note, KINDS.index(p.do), p.target)):
        fields = {key: value for key, value in asdict(item).items() if value}
        lines.append(json.dumps(fields, ensure_ascii=False))
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def status(item: Proposal, corpus: Corpus) -> str:
    """done, open, moved (its text has changed since) or gone (a note is missing)."""
    note = corpus.by_id.get(item.note)
    if note is None or item.target not in corpus.by_id:
        return "gone"
    in_text = any(link.resolved == item.target and not link.parked for link in note.links)
    at_end = any(link.resolved == item.target and link.parked for link in note.links)
    if item.places_link:
        if in_text:
            return "done"
        return "open" if sum(line.count(item.at) for line in note.body) == 1 else "moved"
    if item.do == "drop":
        return "open" if at_end else "done"
    return "open" if in_text else "done"


def weave(note: Note, items: list[Proposal], corpus: Corpus) -> tuple[str, list[str]]:
    """Carry out a note's open decisions. Returns the new text and a log of changes."""
    lines = note.path.read_text(encoding="utf-8").splitlines()
    first = note.body_start - 1
    log: list[str] = []
    linked = {link.resolved for link in note.links if not link.parked}
    leaving = {item.target for item in items if item.do == "drop"}
    for item in items:
        if not item.places_link or status(item, corpus) != "open":
            continue
        for index in range(first, len(lines)):
            if item.at not in lines[index]:
                continue
            text = item.to or item.at
            link = f"[[{item.target}|{item.anchor}]]"
            lines[index] = lines[index].replace(item.at, text.replace(item.anchor, link, 1), 1)
            linked.add(item.target)
            log.append(f"line {index + 1}: linked “{item.anchor}” to {item.target}")
            break
    for item in items:
        if item.do != "unlink" or status(item, corpus) != "open":
            continue
        for index in range(first, len(lines)):
            lines[index], count = _unlink(lines[index], item.target, corpus)
            if count:
                log.append(f"line {index + 1}: removed the link to {item.target}")
    lines, removed = _trim_list(lines, first, linked | leaving, corpus)
    log.extend(removed)
    return "\n".join(lines) + "\n", log


def _unlink(line: str, target: str, corpus: Corpus) -> tuple[str, int]:
    """Remove links to `target`: the words stay, but a pointer in parentheses goes whole."""
    count = 0

    def cut(match: re.Match[str]) -> str:
        nonlocal count
        link = WIKILINK.fullmatch(match[1])
        if link and link[1].strip() and corpus.resolve(link[1]) == target:
            count += 1
            return ""
        return match[0]

    line = re.sub(r" \((?:see )?(\[\[[^\]]*\]\])\)", cut, line)

    def replace(match: re.Match[str]) -> str:
        nonlocal count
        if match[1].strip() and corpus.resolve(match[1]) == target:
            count += 1
            return match[3] or match[1]
        return match[0]

    return WIKILINK.sub(replace, line), count


def _trim_list(
    lines: list[str], first: int, settled: set[str | None], corpus: Corpus
) -> tuple[list[str], list[str]]:
    """Drop entries of a related-notes list whose links are settled, then an empty list."""
    log: list[str] = []
    start = None
    for index in range(first, len(lines)):
        heading = HEADING.match(lines[index])
        if heading and LIST_SECTION.match(heading[2]):
            start, level = index, len(heading[1])
            break
    if start is None:
        return lines, log
    stop = next(
        (
            i
            for i in range(start + 1, len(lines))
            if (h := HEADING.match(lines[i])) and len(h[1]) <= level
        ),
        len(lines),
    )
    kept: list[str] = []
    index = start + 1
    while index < stop:
        block = [lines[index]]
        index += 1
        if LIST_ITEM.match(block[0]):
            while index < stop and lines[index].startswith((" ", "\t")) and not LIST_ITEM.match(lines[index]):
                block.append(lines[index])
                index += 1
            targets = [corpus.resolve(m[1]) for m in WIKILINK.finditer("\n".join(block)) if m[1].strip()]
            if targets and all(target in settled for target in targets):
                log.append(f"end list: removed {', '.join(str(target) for target in targets)}")
                continue
        kept.extend(block)
    if any(line.strip() for line in kept):
        return lines[: start + 1] + kept + lines[stop:], log
    log.append(f"end list: removed the empty “{HEADING.match(lines[start])[2]}” section")
    before = lines[:start]
    while before and not before[-1].strip():
        before.pop()
    after = lines[stop:]
    return before + ([""] + after if after else []), log
