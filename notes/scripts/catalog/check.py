"""Rules that keep tags, categories and links useful.

Errors stop a pull request. They cover what a reader would notice: a tag or
category outside `.notes/taxonomy.yml`, a tag that too few notes carry, a
broken link, and a note whose links stand in a list at its end. Warnings are
questions for whoever edits the note next.
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass

from .corpus import ROOT, Corpus, Note
from .taxonomy import Taxonomy

BASELINE = ROOT / ".notes" / "links-to-weave.txt"
BASELINE_HEADER = """\
# Notes whose links still stand in a list at the end. The site build lets these
# through and nothing else; `npm run validate:notes` still reports one of them
# when you edit it. `npm run catalog -- check --prune` drops the notes that are fixed.
"""

MIN_NOTES = 3  # a tag with fewer notes does not group anything
MAX_SHARE = 0.15  # a tag on more of the site than this narrows nothing down
MIN_CATEGORY, MAX_CATEGORY = 5, 50
MAX_TAGS = 5
MAX_LIST = 3  # links that a list at the end may hold on its own
MAX_REPEATS = 3
EMPTY_LABEL = re.compile(r"(here|this|this note|link|note|see|part \d+|chapter \d+)", re.IGNORECASE)


@dataclass(frozen=True)
class Finding:
    level: str  # "error" or "warning"
    where: str
    message: str
    rule: str

    def __str__(self) -> str:
        return f"{self.level}: {self.where}: {self.message}"


def only_in_list(note: Note) -> list[str]:
    """Notes that the text never links, reached only from the list at the end."""
    in_text = {link.resolved for link in note.links if not link.parked}
    result: list[str] = []
    for link in note.links:
        if link.place == "related" and link.resolved not in in_text and link.resolved not in result:
            result.append(str(link.resolved or link.target))
    return result


def links_wait_at_end(note: Note) -> bool:
    if note.is_hub:
        return False
    waiting = len(only_in_list(note))
    in_text = len({link.resolved for link in note.links if not link.parked})
    return waiting > min(MAX_LIST, in_text)


def check_note(note: Note, taxonomy: Taxonomy, baseline: set[str] = frozenset()) -> list[Finding]:
    findings: list[Finding] = []
    where = note.path.relative_to(ROOT).as_posix()

    def report(level: str, rule: str, message: str) -> None:
        findings.append(Finding(level, where, message, rule))

    if note.category and note.category not in taxonomy.categories:
        report("error", "category", f"category {note.category!r} is not in .notes/taxonomy.yml")
    if not note.category and not note.is_hub:
        report("error", "category", "needs a category")
    for tag in note.tags:
        if tag not in taxonomy.tags:
            report("error", "tag", f"tag {tag!r} is not in .notes/taxonomy.yml{_nearest(tag, taxonomy)}")
    for tag, count in Counter(note.tags).items():
        if count > 1:
            report("error", "tag", f"tag {tag!r} is listed twice")
    if len(note.tags) > MAX_TAGS:
        report("error", "tag", f"has {len(note.tags)} tags; keep the {MAX_TAGS} that fit best")
    if not note.tags and not note.is_hub and note.category != "Essays and Practice":
        report("error", "tag", "needs at least one tag")

    for link in note.links:
        if link.resolved is None:
            report("error", "broken", f"line {link.line}: [[{link.target}]] reaches no note")
    if links_wait_at_end(note) and note.id not in baseline:
        waiting = only_in_list(note)
        report(
            "error",
            "list",
            f"{len(waiting)} links stand only in the list at the end: {', '.join(waiting)}. "
            "Link each one where the text needs it, or cut it",
        )
    if note.is_hub:
        return findings

    in_text = {link.resolved for link in note.links if not link.parked}
    repeated = {link.resolved for link in note.links if link.place == "related"} & in_text
    if repeated:
        report("warning", "repeat", f"the list at the end repeats {len(repeated)} links that the text has")
    for target, count in Counter(link.resolved for link in note.links if not link.parked).items():
        if count > MAX_REPEATS and target != note.id:
            report("warning", "repeat", f"links {target} {count} times")
    empty = sorted({link.label for link in note.links if EMPTY_LABEL.fullmatch(link.label)})
    if empty:
        report("warning", "label", f"link text that names nothing: {', '.join(empty)}")
    return findings


def check_corpus(corpus: Corpus, taxonomy: Taxonomy) -> list[Finding]:
    findings: list[Finding] = []
    where = ".notes/taxonomy.yml"
    notes = [note for note in corpus.published if not note.is_hub]
    tags = Counter(tag for note in notes for tag in note.tags)
    for tag, entry in taxonomy.tags.items():
        if tags[tag] < MIN_NOTES and not entry.growing:
            findings.append(
                Finding(
                    "error",
                    where,
                    f"tag {tag!r} is on {tags[tag]} notes; it needs {MIN_NOTES}, or a `growing:` line that says why",
                    "small",
                )
            )
        if tags[tag] > MAX_SHARE * len(notes):
            findings.append(
                Finding("warning", where, f"tag {tag!r} is on {tags[tag]} notes, too many to browse", "large")
            )
    categories = Counter(note.category for note in corpus.published)
    for name in taxonomy.categories:
        if not MIN_CATEGORY <= categories[name] <= MAX_CATEGORY:
            findings.append(
                Finding(
                    "warning",
                    where,
                    f"category {name!r} holds {categories[name]} notes; between {MIN_CATEGORY} and {MAX_CATEGORY} works best",
                    "large" if categories[name] > MAX_CATEGORY else "small",
                )
            )
    return findings


def load_baseline() -> set[str]:
    if not BASELINE.exists():
        return set()
    lines = BASELINE.read_text(encoding="utf-8").splitlines()
    return {line.strip() for line in lines if line.strip() and not line.startswith("#")}


def save_baseline(ids: set[str]) -> None:
    BASELINE.write_text(BASELINE_HEADER + "".join(f"{i}\n" for i in sorted(ids)), encoding="utf-8")


def _nearest(tag: str, taxonomy: Taxonomy) -> str:
    from difflib import get_close_matches

    slug = re.sub(r"[\s_]+", "-", tag.strip().lower())
    close = get_close_matches(slug, taxonomy.tags, n=2, cutoff=0.75)
    return f"; did you mean {' or '.join(close)}?" if close else ""
