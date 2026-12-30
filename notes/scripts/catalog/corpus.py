"""Read the notes: frontmatter, and every internal link with where it stands."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from functools import cached_property
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTENT = ROOT / "content"
NOTE_SUFFIXES = {".md", ".mdx"}

WIKILINK = re.compile(r"(?<!!)\[\[([^\]|#\\]*)(#[^\]|\\]*)?(?:\\?\|([^\]]*))?\]\]")
# [words](/path#heading), the other way to link a note. A path with a file ending is a download.
SITE_LINK = re.compile(r"(?<!!)\[([^\]\[]*)\]\((/[^)\s#]*)(#[^)\s]*)?\)")
HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
LIST_ITEM = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+")
FENCE = re.compile(r"^\s*(?:>\s*)*(```+|~~~+)")
LIST_SECTION = re.compile(
    r"^(related( notes| sections| reading| links| topics)?|see also|further reading|next steps|where to go next)\W*$",
    re.IGNORECASE,
)
SOURCE_SECTION = re.compile(r"^(sources|references|bibliography)\W*$", re.IGNORECASE)


@dataclass(frozen=True)
class Link:
    """One link to a note. `place` is prose, list, table, heading, related or sources."""

    target: str
    fragment: str
    label: str
    line: int
    place: str
    position: float  # 0.0 at the first word of the note's own text, 1.0 at its last
    resolved: str | None  # id of the note it reaches, or None when it is broken

    @property
    def parked(self) -> bool:
        return self.place in {"related", "sources"}


@dataclass
class Note:
    path: Path
    meta: dict[str, object]
    body: list[str]
    body_start: int  # line number of the first body line, counted from 1
    links: list[Link] = field(default_factory=list)
    words: int = 0  # words of the note's own text, without code and related lists

    @cached_property
    def id(self) -> str:
        return self.path.relative_to(CONTENT).with_suffix("").as_posix()

    @cached_property
    def folder(self) -> str:
        return self.path.parent.relative_to(CONTENT).as_posix()

    @property
    def title(self) -> str:
        return str(self.meta.get("title", "")).strip("\"'")

    @property
    def description(self) -> str:
        return str(self.meta.get("description", "")).strip("\"'")

    @property
    def category(self) -> str:
        return str(self.meta.get("category", "")).strip("\"'")

    @property
    def tags(self) -> list[str]:
        tags = self.meta.get("tags", [])
        return [str(tag).strip("\"'") for tag in tags] if isinstance(tags, list) else []

    @property
    def archived(self) -> bool:
        return str(self.meta.get("archive", "")).strip("\"'").lower() in {"true", "yes", "1"}

    @cached_property
    def hidden(self) -> bool:
        """Left out of every list, search and tag page: see `.hidden` in src/site/corpus.ts."""
        if str(self.meta.get("hidden", "")).lower() == "true":
            return True
        folders = [f for f in self.path.parents if f == CONTENT or CONTENT in f.parents]
        return any((folder / ".hidden").exists() for folder in folders)

    @property
    def is_hub(self) -> bool:
        """An index page. Its job is to list other notes, so list links are fine there."""
        return self.path.stem == "index"

    @property
    def aliases(self) -> list[str]:
        aliases = self.meta.get("aliases", [])
        return [str(a).strip("\"'") for a in aliases] if isinstance(aliases, list) else []


class Corpus:
    def __init__(self, notes: list[Note]):
        self.notes = notes
        self.by_id = {note.id: note for note in notes}
        self._lookup = self._build_lookup()
        for note in notes:
            note.links, note.words = scan(note, self.resolve)

    def _build_lookup(self) -> dict[str, str]:
        lookup: dict[str, str] = {}
        stems: dict[str, set[str]] = {}
        for note in self.notes:
            lookup[note.id.lower()] = note.id
            if note.is_hub:
                lookup[note.folder.lower()] = note.id
            stems.setdefault(note.path.stem.lower(), set()).add(note.id)
        for note in self.notes:
            for alias in note.aliases:
                lookup.setdefault(normalize_page_slug(alias).lower(), note.id)
        for stem, ids in stems.items():
            if len(ids) == 1:
                lookup.setdefault(stem, next(iter(ids)))
        return lookup

    def resolve(self, target: str) -> str | None:
        slug = normalize_page_slug(target).lower()
        slug = re.sub(r"\.mdx?$", "", slug)
        return self._lookup.get(slug)

    @property
    def published(self) -> list[Note]:
        return [note for note in self.notes if not note.archived]

    @property
    def listed(self) -> list[Note]:
        """What a reader can come across. Hidden notes have a page and nothing that leads there."""
        return [note for note in self.published if not note.hidden]

    def inbound(self) -> dict[str, list[tuple[Note, Link]]]:
        result: dict[str, list[tuple[Note, Link]]] = {note.id: [] for note in self.notes}
        for note in self.notes:
            for link in note.links:
                if link.resolved and link.resolved != note.id:
                    result[link.resolved].append((note, link))
        return result

    def find(self, name: str) -> Note:
        """The note a person means by a path, an id, an alias or a unique part of an id."""
        cleaned = re.sub(r"^(\./)?(notes/)?content/", "", name.strip())
        resolved = self.resolve(cleaned)
        if resolved:
            return self.by_id[resolved]
        matches = [note for note in self.notes if cleaned.lower() in note.id.lower()]
        if len(matches) == 1:
            return matches[0]
        if not matches:
            raise SystemExit(f"no note matches {name!r}")
        listing = "\n  ".join(note.id for note in matches[:15])
        raise SystemExit(f"{name!r} matches {len(matches)} notes:\n  {listing}")


def split_frontmatter(text: str) -> tuple[list[str] | None, list[str]]:
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return None, lines
    for idx in range(1, len(lines)):
        if lines[idx].strip() == "---":
            return lines[1:idx], lines[idx + 1 :]
    return None, lines


def parse_frontmatter(lines: list[str]) -> dict[str, object]:
    data: dict[str, object] = {}
    i = 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
            continue
        if re.match(r"^[A-Za-z_][A-Za-z0-9_-]*:\s*$", line):
            key = line.split(":", 1)[0].strip()
            values: list[str] = []
            i += 1
            while i < len(lines) and (lines[i].startswith("  - ") or not lines[i].strip()):
                if lines[i].startswith("  - "):
                    values.append(lines[i][4:].strip())
                i += 1
            data[key] = values
            continue
        if ":" in line:
            key, value = line.split(":", 1)
            data[key.strip()] = value.strip().strip('"')
        i += 1
    return data


def normalize_page_slug(value: str) -> str:
    slug = value.strip().strip("\"'").split("#", 1)[0].split("?", 1)[0]
    slug = slug.strip("/")
    if slug.endswith(".html"):
        slug = slug[: -len(".html")]
    if slug.endswith("/index"):
        slug = slug[: -len("/index")]
    return slug


def read_note(path: Path) -> Note | None:
    lines = path.read_text(encoding="utf-8").splitlines()
    frontmatter, body = split_frontmatter("\n".join(lines))
    if frontmatter is None:
        return None
    return Note(path, parse_frontmatter(frontmatter), body, len(lines) - len(body) + 1)


def load(content: Path = CONTENT) -> Corpus:
    paths = sorted(
        p
        for p in content.rglob("*")
        if p.suffix in NOTE_SUFFIXES and p.is_file() and "templates" not in p.relative_to(content).parts
    )
    return Corpus([note for note in map(read_note, paths) if note is not None])


def scan(note: Note, resolve) -> tuple[list[Link], int]:
    """Find each link to a note and the kind of text it stands in.

    Positions run over the note's own words. Words in code blocks and in a
    related or sources section do not count, so a long reference list does not
    make every link above it look early.
    """
    found: list[tuple[str, str, str, int, str, int]] = []
    words = 0
    fence: str | None = None
    section = ""  # "related" or "sources" while inside such a section
    section_level = 0
    closing = closing_list(note.body)
    for offset, line in enumerate(note.body):
        marker = FENCE.match(line)
        if marker:
            kind = marker[1][:3]
            fence = kind if fence is None else (None if fence == kind else fence)
            continue
        if fence is not None:
            continue
        heading = HEADING.match(line)
        if heading:
            level, text = len(heading[1]), heading[2]
            if section and level <= section_level:
                section = ""
            if not section:
                if LIST_SECTION.match(text):
                    section, section_level = "related", level
                elif SOURCE_SECTION.match(text):
                    section, section_level = "sources", level
        in_closing = closing is not None and offset >= closing
        place = section or ("related" if in_closing and not heading else place_of(line, bool(heading)))
        # Inline code can hold text that only looks like a link.
        visible = re.sub(r"`[^`]*`", lambda m: "x" * len(m[0]), line)
        listed = bool(section) or in_closing
        hits = [(m.start(), m[1].strip(), m[2] or "", (m[3] or m[1]).strip()) for m in WIKILINK.finditer(visible)]
        for m in SITE_LINK.finditer(visible):
            if is_page(m[2]):
                hits.append((m.start(), m[2], m[3] or "", m[1].strip()))
        for start, target, fragment, label in sorted(hits):
            before = 0 if listed else len(line[:start].split())
            found.append((target, fragment, label, offset, place, words + before))
        if not listed:
            words += len(line.split())

    links = []
    for target, fragment, label, offset, place, at in found:
        # [[#Heading]] points inside the note itself.
        resolved = resolve(target) if target else note.id
        position = 1.0 if place in {"related", "sources"} else at / max(words, 1)
        links.append(Link(target, fragment, label, note.body_start + offset, place, position, resolved))
    return links, words


def is_page(path: str) -> bool:
    """A site path that names a page. `/tags/x` and files have no note behind them."""
    return "." not in path.rsplit("/", 1)[-1] and not path.startswith("/tags") and path != "/"


def closing_list(body: list[str]) -> int | None:
    """Where a last section starts that holds only a list of links, whatever its heading says."""
    start = level = None
    fence = False
    for offset, line in enumerate(body):
        if FENCE.match(line):
            fence = not fence
        heading = None if fence else HEADING.match(line)
        if not heading:
            continue
        if SOURCE_SECTION.match(heading[2]):
            body = body[:offset]
            break
        start, level = offset, len(heading[1])
    if start is None or level is None:
        return None
    lines = [line for line in body[start + 1 :] if line.strip()]
    items = [line for line in lines if LIST_ITEM.match(line)]
    entries = [line for line in items if place_of(line, False) == "list"]
    # Lines that continue an entry are indented. Anything else is text of the note.
    text = [line for line in lines if not LIST_ITEM.match(line) and not line.startswith((" ", "\t"))]
    return start if len(entries) >= 3 and len(entries) == len(items) and not text else None


def place_of(line: str, is_heading: bool) -> str:
    if is_heading:
        return "heading"
    text = re.sub(r"^\s*(?:>\s*)+", "", line)
    if text.lstrip().startswith("|"):
        return "table"
    if LIST_ITEM.match(text):
        # A list item that is a sentence with a link inside it reads as prose.
        # One that opens with the link is an entry in a list of links.
        rest = LIST_ITEM.sub("", text, count=1).lstrip("*_ ")
        return "list" if rest.startswith("[[") or SITE_LINK.match(rest) else "prose"
    return "prose"
