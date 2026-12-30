#!/usr/bin/env python3
"""Find breaks of .notes/style-guide.md that a script can find.

    npm run prose -- content/systems/networks     what to change, by line
    npm run prose -- --rank                       every note, most findings first

"fix" findings break a rule wherever they stand, and make the command fail.
"look" findings may be right in their place: read the sentence and decide.
A clean report doesn't mean that the prose is good. Quotations, code, maths and
personal essays are not checked.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
SKIP = ("thoughts/", "reference/slides/", "templates/")
# Exercises and lookup tables may be headed by the question that they answer.
MAY_ASK = re.compile(r"cheatsheet|/problems|/practice/|/distributions\.|reading-guide|/quiz|/labs?/")

FIX = [
    ("dash", r"—|\s–\s", "no dash as punctuation"),
    ("stage", r"\b(?:[Gg]uess (?:how|which|what|the|where|before)|[Bb]efore you (?:look|read on|press|scroll)|[Tt]ry to (?:break|beat|lose|fool|find|get|make)\b"
     r"|[Cc]an you (?:find|spot|see|guess|beat|get|make)|[Nn]ow (?:press|pull|drag|guess|start over)|[Gg]et the total as low|as few \w+ as you can"
     r"|as you'd (?:hope|think|expect)|than you'd (?:hope|think|expect)|[Yy]ou (?:may|might) have (?:guessed|noticed|been caught)|[Tt]ake a guess|(?:^|[.!?] )Decide which)", "state the result, don't stage it"),
    ("self", r"\b(?:[Tt]his (?:note|article|post)\b|[Bb]elow we\b)", "the text doesn't discuss itself"),
    ("drama", r"\b(?:ruins|painful(?:ly)?|secretly|honestly|magically|suspects|culprit|villain|betrays?|doomed|hopeless|haunts?|lurks?)\b", "theatrical word"),
    ("phrase", r"\b(?:[Tt]he catch\b|[Tt]he trick is|[Ii]n disguise|[Tt]urns? out to be|(?:won't|doesn't) go[.;]|[Hh]ere's (?:the|why|where)|[Tt]hat's (?:it|all)\b|[Ee]nter \w+\.|[Ii]t's worth noting|(?:^|\. )Note that|[Nn]o free lunch|[Ii]n a nutshell|[Aa]t its (?:core|heart)|[Uu]nder the hood|[Bb]ehind the scenes|[Tt]he whole (?:story|point|game))", "stock phrase"),
    ("puff", r"\b(?:crucially|delves?|elegant(?:ly)?|beautiful(?:ly)?|remarkabl[ey]|strikingly|notorious(?:ly)?|infamous(?:ly)?|seamless(?:ly)?)\b", "praise or emphasis instead of a fact"),
]
LOOK = [
    ("self", r"\b(?:[Tt]his (?:page|section)|on the page)\b(?! table| fault| frame)", "the text doesn't discuss itself; fine for a page of memory"),
    ("drama", r"\b(?:forever|ruin|suspect|storm|disaster|nightmare|guilty|innocent|survives?|dies|escapes?)\b", "theatrical, or the field's term?"),
    ("economy", r"\b(?:buys?|bought|pays? for|paid for|wins?|won|beats?|cheap(?:ly|er|est)?|for free|a bargain|bets?)\b", "is there a precise term?"),
    ("human", r"\b(?:knows?|remembers?|forgets?|wants?|cares?|refuses?|believes?|trusts?|decides?|agrees?|notices?|lies|promises?|hopes?|sees?|learns?|tells?|asks?)\b", "a human trait, unless a person does it"),
    ("people", r"\b(?:[Nn]obody|[Ss]omebody|[Ss]omeone|[Aa]nyone|[Aa]nybody|[Ee]veryone|[Ee]verybody)\b", "who, exactly?"),
    ("you", r"\b(?:[Yy]ou|[Yy]our|[Yy]ours|[Yy]ou're|[Yy]ou'd|[Yy]ou'll|[Yy]ou've)\b", "only in instructions"),
    ("contrast", r"\b(?:not (?:just|only|merely)\b|(?:isn't|aren't|wasn't|is not|are not) [^.;:]{3,60}[.;] (?:[Ii]t|[Tt]hey)(?:'s| is| are|'re)\b)|, not (?:a|an|the|by|from|in|on|to|with|its|his)\b", "is the contrast the claim?"),
    ("linker", r"(?:^|(?<=[.!?] ))(?:So|And|But|Now|Yet|Still|Then)\b(?!-)", "opens on a linking word"),
]
SHORT = 4  # words; a full sentence this short is mostly there for effect


def prose_lines(text: str):
    """(line number, kind, text) for what a reader reads as prose."""
    lines = text.split("\n")
    i = 0
    if lines and lines[0].strip() == "---":
        i = 1
        while i < len(lines) and lines[i].strip() != "---":
            found = re.match(r"(description):\s*(.+)", lines[i])
            if found:
                yield i + 1, "description", found[2].strip().strip("\"'")
            i += 1
        i += 1
    fence = None
    maths = False
    while i < len(lines):
        line = lines[i]
        number = i + 1
        i += 1
        bare = line.strip()
        mark = re.match(r"\s*(?:>\s*)*(```+|~~~+)", line)
        if mark:
            fence = None if fence and mark[1].startswith(fence) else (fence or mark[1])
            continue
        if fence:
            continue
        if bare.startswith("$$") or bare.endswith("$$"):
            if bare.count("$$") % 2:
                maths = not maths
            continue
        if maths or not bare or bare.startswith("{/*"):
            continue
        if bare.startswith("#"):
            yield number, "heading", clean(bare.lstrip("#").strip())
        elif bare.startswith("|"):
            if not re.fullmatch(r"[|:\- ]+", bare):
                yield number, "table", clean(re.sub(r"(?<!\\)\|", " · ", bare))
        elif bare.startswith("<summary>"):
            yield number, "summary", clean(bare)
        elif re.match(r">(?! ?\[!)", bare) and not re.search(r"\[!\w+\]", text):
            continue  # a quotation
        else:
            yield number, "text", clean(bare)


def clean(line: str) -> str:
    line = re.sub(r"\\([{}<|])", r"\1", line)
    line = re.sub(r"`[^`]*`", "CODE", line)
    line = re.sub(r"\$[^$]+\$", "MATH", line)
    line = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", line)
    line = re.sub(r"\[\[[^\]|]*\\?\|([^\]]*)\]\]", r"\1", line)
    line = re.sub(r"\[\[([^\]]*)\]\]", r"\1", line)
    line = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", line)
    line = re.sub(r"<Side>", " (", line)
    line = re.sub(r"</Side>", ") ", line)
    line = re.sub(r"</?[A-Za-z][^>]*>", "", line)
    line = re.sub(r"“[^”]*”|\"[^\"]*\"", "QUOTE", line)
    line = line.replace("’", "'")
    return re.sub(r"\*\*|__|(?<!\w)[*_]|[*_](?!\w)", "", line).strip()


def sentences(line: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])[)]?\s+(?=[A-Z(\"“])", re.sub(r"\b(e\.g|i\.e|vs|et al|cf|Fig|Sec|Eq|approx)\.", r"\1", line))
    return [p for p in parts if re.search(r"[a-z]", p)]


def check(path: Path):
    rel = path.relative_to(CONTENT).as_posix()
    text = path.read_text(encoding="utf-8")
    found, words, lengths = [], 0, []
    ask = not MAY_ASK.search("/" + rel) and not rel.startswith("reference/")
    for number, kind, line in prose_lines(text):
        n = len(re.findall(r"[A-Za-z0-9][\w'’.-]*", line))
        words += n
        for name, pattern, why in FIX:
            for hit in re.finditer(pattern, line):
                if name == "dash" and kind == "table":
                    continue
                found.append((number, "fix", name, why, near(line, hit)))
        if ask and "?" in line:
            for hit in re.finditer(r"\?(?=\s|$|\))", line):
                found.append((number, "fix", "question", "state the answer instead", near(line, hit, 60)))
        for name, pattern, why in LOOK:
            for hit in re.finditer(pattern, line):
                found.append((number, "look", name, why, near(line, hit)))
        if kind != "text":
            continue
        listed = re.match(r"([-*+]|\d+\.)\s", line)
        if n > 100 and not listed:
            found.append((number, "look", "dense", f"paragraph of {n} words", line[:60]))
        for s in sentences(line):
            size = len(s.split())
            lengths.append(size)
            if size <= SHORT and not listed and s.endswith((".", "!")) and not s.startswith(("(", "**")) and "MATH" not in s:
                found.append((number, "look", "short", "for effect?", s))
    return found, words, (sum(lengths) / len(lengths) if lengths else 0)


def near(line: str, hit: re.Match, before: int = 25) -> str:
    return line[max(0, hit.start() - before): hit.end() + 25].strip()


def notes(paths: list[str]) -> list[Path]:
    out: set[Path] = set()
    for raw in paths or ["content"]:
        path = next((p for p in (Path(raw), ROOT / raw, CONTENT / raw, *(CONTENT / f"{raw}{x}" for x in (".mdx", ".md"))) if p.exists()), None)
        if path is None:
            sys.exit(f"no such note: {raw}")
        path = path.resolve()
        out |= {path} if path.is_file() else {p for p in path.rglob("*") if p.suffix in (".md", ".mdx")}
    return sorted(p for p in out if CONTENT in p.parents and not p.relative_to(CONTENT).as_posix().startswith(SKIP)
                  and p.name != "README.md" and p.read_text(encoding="utf-8").startswith("---"))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("paths", nargs="*")
    parser.add_argument("--rank", action="store_true", help="one line for each note, most findings per 1,000 words first")
    parser.add_argument("--fix", action="store_true", help="show only what has to change")
    args = parser.parse_args()
    rows, broken = [], 0
    for path in notes(args.paths):
        found, words, mean = check(path)
        fixes = [f for f in found if f[1] == "fix"]
        broken += len(fixes)
        rel = path.relative_to(CONTENT).as_posix()
        if args.rank:
            weight = 3 * len(fixes) + len(found) - len(fixes)
            rows.append((1000 * weight / max(words, 200), len(fixes), len(found) - len(fixes), words, mean, rel))
            continue
        shown = fixes if args.fix else found
        if shown:
            print(f"\n{rel}: {len(fixes)} to fix, {len(found) - len(fixes)} to look at, {words} words, {mean:.0f} a sentence")
            for number, level, name, why, words_near in sorted(shown):
                print(f"  {number:4} {level:4} {name:8} …{words_near}…  ({why})")
    if args.rank:
        print("score  fix look words mean note")
        for score, fixes, looks, words, mean, rel in sorted(rows, reverse=True):
            print(f"{score:5.0f} {fixes:4} {looks:4} {words:5} {mean:4.0f} {rel}")
    elif not broken:
        print("nothing that has to change")
    sys.exit(1 if broken and not args.rank else 0)


if __name__ == "__main__":
    main()
