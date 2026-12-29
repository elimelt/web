#!/usr/bin/env python3
"""Look at and change the categories, tags and links of the notes.

Run it as `npm run catalog -- <command>`. Notes can be named by path, by id or
by any part of an id that is unique.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter, defaultdict
from dataclasses import replace
from pathlib import Path

import validate_notes
from catalog import check as rules
from catalog import corpus as notes_on_disk
from catalog import edit, proposals, retired, taxonomy
from catalog.corpus import ROOT, Corpus, Note
from write_redirects import slug_tag


def bar(count: int, scale: float = 1.0) -> str:
    return "█" * max(1, round(count * scale)) if count else ""


def summary(corpus: Corpus) -> None:
    notes = corpus.published
    tags = Counter(slug_tag(tag) for note in notes for tag in note.tags)
    places = Counter(link.place for note in notes for link in note.links)
    pages = [note for note in notes if not note.is_hub]
    waiting = [note for note in pages if rules.links_wait_at_end(note)]
    repeats = sum(
        len({x.resolved for x in n.links if x.parked} & {x.resolved for x in n.links if not x.parked})
        for n in pages
    )
    print(f"{len(notes)} published notes, {len(notes) - len(pages)} of them index pages")
    print(f"{len({note.category for note in notes if note.category})} categories")
    print(
        f"{len(tags)} tags: {sum(c == 1 for c in tags.values())} on one note, "
        f"{sum(c == 2 for c in tags.values())} on two"
    )
    print("links by place: " + ", ".join(f"{place} {count}" for place, count in places.most_common()))
    print(f"{len(waiting)} notes whose links wait in a list at the end")
    print(f"{repeats} links in those lists that the text already has")
    states = Counter(proposals.status(item, corpus) for item in proposals.load())
    if states:
        print("link proposals: " + ", ".join(f"{state} {count}" for state, count in states.most_common()))


def show_tags(corpus: Corpus, name: str | None) -> None:
    vocabulary = taxonomy.load().tags
    by_tag: dict[str, list[Note]] = defaultdict(list)
    for note in corpus.published:
        for tag in note.tags:
            by_tag[tag].append(note)
    if name:
        members = by_tag.get(name, [])
        if name in vocabulary:
            print(f"{name}: {vocabulary[name].covers}")
        elif not members:
            raise SystemExit(f"no note carries {name!r}, and .notes/taxonomy.yml does not list it")
        beside = Counter(tag for note in members for tag in note.tags if tag != name)
        for note in members:
            print(f"  {note.id}  ({note.category or 'no category'})")
        print("often with: " + ", ".join(f"{tag} {count}" for tag, count in beside.most_common(6)))
        return
    for tag in sorted(set(vocabulary) | set(by_tag), key=lambda t: (-len(by_tag[t]), t)):
        note = vocabulary[tag].covers if tag in vocabulary else "NOT IN THE TAXONOMY"
        print(f"{len(by_tag[tag]):4} {tag:26} {note}")


def show_categories(corpus: Corpus, name: str | None) -> None:
    vocabulary = taxonomy.load().categories
    by_category: dict[str, list[Note]] = defaultdict(list)
    for note in corpus.published:
        by_category[note.category or "(none)"].append(note)
    if name:
        for note in by_category.get(name, []):
            print(f"  {note.id}  [{', '.join(note.tags)}]")
        return
    for category in sorted(set(vocabulary) | set(by_category), key=lambda c: -len(by_category[c])):
        known = category in vocabulary or category == "(none)"
        print(f"{len(by_category[category]):4} {category:30} {bar(len(by_category[category]))}{'' if known else '  NOT IN THE TAXONOMY'}")


def show_note(corpus: Corpus, name: str) -> None:
    note = corpus.find(name)
    print(f"{note.title}\n{note.path.relative_to(ROOT)}")
    print(f"category: {note.category or 'none'}\ntags: {', '.join(note.tags) or 'none'}\nwords: {note.words}")
    print("\nlinks out:")
    for link in note.links:
        where = "end" if link.parked else f"{link.position:4.0%}"
        print(f"  line {link.line:4} {where:>4} {link.place:8} {link.label!r} -> {link.resolved or link.target + ' (BROKEN)'}")
    print("\nlinked from:")
    for source, link in corpus.inbound()[note.id]:
        print(f"  {source.id} ({link.place}) {link.label!r}")
    mine = [item for item in proposals.load() if item.note == note.id]
    if mine:
        print("\nproposals:")
        for item in mine:
            print_proposal(item, corpus)


def print_proposal(item: proposals.Proposal, corpus: Corpus) -> None:
    print(f"  [{proposals.status(item, corpus)}] {item.do} {item.target}\n      why: {item.why}")
    if item.places_link:
        print("      at:  " + (item.to or item.at).replace(item.anchor, f"[[{item.anchor}]]", 1))


def show_links(corpus: Corpus, which: str) -> None:
    pages = [note for note in corpus.published if not note.is_hub]
    if which == "end":
        found = [note for note in pages if rules.links_wait_at_end(note)]
        for note in sorted(found, key=lambda n: -len(rules.only_in_list(n))):
            in_text = len({link.resolved for link in note.links if not link.parked})
            print(f"{len(rules.only_in_list(note)):3} only at the end, {in_text:2} in the text  {note.id}")
    elif which == "broken":
        for note in corpus.published:
            for link in note.links:
                if link.resolved is None:
                    print(f"{note.path.relative_to(ROOT)}:{link.line}: [[{link.target}]]")
    else:
        inbound = corpus.inbound()
        for note in pages:
            sources = [source for source, link in inbound[note.id] if not source.is_hub and not link.parked]
            if not sources:
                hubs = sum(source.is_hub for source, _ in inbound[note.id])
                print(f"{note.id}  (in {hubs} index pages, {len(inbound[note.id]) - hubs} lists at the end)")


def show_proposals(corpus: Corpus, name: str | None, state: str | None) -> None:
    items = proposals.load()
    if name:
        note = corpus.find(name).id
        items = [item for item in items if item.note == note]
    if state:
        items = [item for item in items if proposals.status(item, corpus) == state]
    if not name and not state:
        by_note: dict[str, Counter[str]] = defaultdict(Counter)
        for item in items:
            by_note[item.note][proposals.status(item, corpus)] += 1
        for note_id, states in by_note.items():
            print(f"{note_id}: " + ", ".join(f"{s} {c}" for s, c in states.items()))
        return
    last = None
    for item in items:
        if item.note != last:
            print(item.note)
            last = item.note
        print_proposal(item, corpus)


def weave(corpus: Corpus, names: list[str], write: bool) -> None:
    everything = proposals.load()
    for name in names:
        note = corpus.find(name)
        text, log = proposals.weave(note, [p for p in everything if p.note == note.id], corpus)
        print(note.id)
        for line in log or ["nothing to do"]:
            print(f"  {line}")
        if write and log:
            note.path.write_text(text, encoding="utf-8")
    if not write:
        print("\nNothing was written. Add --write to change the notes, then read each sentence again.")


def rename_tag(corpus: Corpus, old: str, new: str) -> None:
    if new not in taxonomy.load().tags:
        raise SystemExit(f"add {new!r} to .notes/taxonomy.yml first, and remove {old!r} from it")
    changed = 0
    for note in corpus.notes:
        if old in note.tags:
            tags = list(dict.fromkeys(new if tag == old else tag for tag in note.tags))
            edit.set_tags(note.path, tags)
            changed += 1
    mapping = retired.load()
    retired.retire(mapping, slug_tag(old), f"tags/{new}")
    retired.revive(mapping, {new})
    retired.save(mapping)
    print(f"{old} -> {new} on {changed} notes; /tags/{slug_tag(old)} now leads to /tags/{new}")


def retag(corpus: Corpus, plan_path: Path) -> None:
    """Apply {"notes": {id: {"category": ..., "tags": [...]}}, "retired": {old: target}}."""
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    before: dict[str, list[str]] = defaultdict(list)
    after: set[str] = set()
    for note in corpus.notes:
        change = plan["notes"].get(note.id, {})
        if not note.archived:
            for tag in note.tags:
                before[slug_tag(tag)].append(note.id)
            after.update(slug_tag(tag) for tag in change.get("tags", note.tags))
        if "tags" in change and change["tags"] != note.tags:
            edit.set_tags(note.path, change["tags"])
        if "category" in change and change["category"] != note.category:
            edit.set_category(note.path, change["category"])
    mapping = retired.load()
    undecided = []
    for slug, members in sorted(before.items()):
        if slug in after:
            continue
        target = plan.get("retired", {}).get(slug)
        if target is None and len(members) == 1:
            target = members[0]  # the page listed one note, so lead there
        if target is None:
            undecided.append(slug)
            target = "tags"
        retired.retire(mapping, slug, target)
    retired.revive(mapping, after)
    retired.save(mapping)
    print(f"{len(before)} tags before, {len(after)} after; {len(mapping)} old tag pages lead somewhere else")
    if undecided:
        print("lead to the list of tags for want of a better target: " + ", ".join(undecided))


def site_findings(corpus: Corpus, vocabulary: taxonomy.Taxonomy) -> list[rules.Finding]:
    """How many notes each tag has. While the whole site is being rewritten, many pull
    requests change those counts at once, so on that branch they are only warnings."""
    found = rules.check_corpus(corpus, vocabulary)
    if os.environ.get("GITHUB_BASE_REF") == "notes/rewrite":
        return [replace(f, level="warning") for f in found]
    return found


def run_check(corpus: Corpus, names: list[str], prune: bool, build: bool, changed: bool) -> int:
    vocabulary = taxonomy.load()
    baseline = rules.load_baseline()
    if prune:
        still = {n.id for n in corpus.published if n.id in baseline and rules.links_wait_at_end(n)}
        rules.save_baseline(still)
        print(f"{len(baseline) - len(still)} notes fixed, {len(still)} left")
        return 0
    if changed:
        paths = set(validate_notes.git_changed_markdown_files())
        names = [note.id for note in corpus.notes if note.path in paths]
        if not names:
            print("No notes changed.")
            return 0
    chosen = [corpus.find(name) for name in names] or corpus.published
    # Someone who names a note is working on it, so the baseline does not excuse it.
    excused = set() if names else baseline
    findings = [f for note in chosen for f in rules.check_note(note, vocabulary, excused)]
    if not names:
        findings += site_findings(corpus, vocabulary)
    errors = [f for f in findings if f.level == "error"]
    # A pull request that breaks a rule fails its build. A deploy of main does
    # not, because two pull requests can each pass and only break a rule together.
    deploying = build and os.environ.get("GITHUB_EVENT_NAME") == "push"
    for finding in errors if build else findings:
        if build and os.environ.get("GITHUB_ACTIONS"):
            level = "warning" if deploying else "error"
            print(f"::{level} file=notes/{finding.where}::{finding.message}")
        else:
            print(finding)
    warnings = len(findings) - len(errors)
    print(f"Checked {len(chosen)} notes: {len(errors)} errors, {warnings} warnings.")
    return 1 if errors and not deploying else 0


def write_tag_pages(content: Path) -> None:
    """Give each tag's page its description, in the build's copy of the notes."""
    folder = content / "tags"
    folder.mkdir(exist_ok=True)
    tags = taxonomy.load().tags
    for tag, entry in tags.items():
        text = f"---\ntitle: {tag}\ndescription: {json.dumps(entry.covers)}\n---\n\n{entry.covers}\n"
        (folder / f"{tag}.md").write_text(text, encoding="utf-8")
    print(f"Described {len(tags)} tag pages.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True, metavar="command")

    def command(name: str, text: str) -> argparse.ArgumentParser:
        return commands.add_parser(name, help=text, description=text)

    command("summary", "Counts of notes, categories, tags and links.")
    command("tags", "Every tag, or the notes that carry one.").add_argument("tag", nargs="?")
    command("categories", "Every category, or the notes in one.").add_argument("category", nargs="?")
    command("note", "One note: its tags, its links and where they stand, and what links to it.").add_argument("note")
    command("links", "Notes that need a look.").add_argument(
        "which",
        choices=["end", "broken", "unlinked"],
        help="links waiting at the end, links to nothing, or notes that no other note's text links",
    )
    p = command("proposals", "Recorded decisions on links, for one note or in one state.")
    p.add_argument("note", nargs="?")
    p.add_argument("--state", choices=["open", "moved", "done", "gone"])
    p = command("weave", "Carry out the link proposals of some notes.")
    p.add_argument("notes", nargs="+")
    p.add_argument("--write", action="store_true", help="change the files; without it, only show what would change")
    p = command("rename-tag", "Rename a tag, or merge it into another, and keep its old page working.")
    p.add_argument("old")
    p.add_argument("new")
    command("retag", "Apply a JSON plan of new tags and categories.").add_argument("plan", type=Path)
    p = command("check", "Report tags, categories and links that break the rules.")
    p.add_argument("notes", nargs="*", help="notes to check; every note when none is named")
    p.add_argument("--changed", action="store_true", help="only notes that git shows as changed")
    p.add_argument("--prune", action="store_true", help="drop fixed notes from .notes/links-to-weave.txt")
    p.add_argument("--build", action="store_true", help="print only errors, and never stop a deploy of main")
    command("map", "Write a page that shows every note, tag and link position.").add_argument(
        "output", type=Path, nargs="?", default=ROOT / "work" / "catalog.html"
    )
    command("tag-pages", "Write tag descriptions into a copy of the content.").add_argument("content", type=Path)

    args = parser.parse_args()
    if args.command == "tag-pages":
        write_tag_pages(args.content)
        return 0
    corpus = notes_on_disk.load()
    match args.command:
        case "summary":
            summary(corpus)
        case "tags":
            show_tags(corpus, args.tag)
        case "categories":
            show_categories(corpus, args.category)
        case "note":
            show_note(corpus, args.note)
        case "links":
            show_links(corpus, args.which)
        case "proposals":
            show_proposals(corpus, args.note, args.state)
        case "weave":
            weave(corpus, args.notes, args.write)
        case "rename-tag":
            rename_tag(corpus, args.old, args.new)
        case "retag":
            retag(corpus, args.plan)
        case "check":
            return run_check(corpus, args.notes, args.prune, args.build, args.changed)
        case "map":
            from catalog import page

            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(page.render(corpus), encoding="utf-8")
            print(args.output)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except BrokenPipeError:
        sys.stderr.close()
