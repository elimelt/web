"""Which lines of Lampson's "Hints for Computer System Design" does a first pass read?

    pdftotext -bbox-layout hints-for-computer-system-design.pdf hints.html
    pdftotext -layout hints-for-computer-system-design.pdf hints.txt
    python3 first_pass.py hints.html hints.txt > pages.json

Writes [kind, left, middle, right, words] for each line of each page, in points,
and no text of the paper. Running footers are left out. The second file is only
used to count the words again, in another way."""
import json
import re
import sys

KINDS = ["title", "abstract", "introduction", "heading", "figure 1", "body",
         "conclusion", "acknowledgments", "references"]
SECTIONS = {"Abstract": "abstract", "1. Introduction": "introduction",
            "2. Functionality": "body", "5. Conclusion": "conclusion",
            "Acknowledgments": "acknowledgments", "References": "references"}
FOOTER = "Hints for Computer System Design"

LINE = re.compile(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</line>', re.S)


def pages(html):
    section = "title"
    for body in re.findall(r"<page [^>]*>(.*?)</page>", html, re.S):
        found = []
        for m in LINE.finditer(body):
            x0, y0, x1, y1 = (float(v) for v in m.groups()[:4])
            words = re.findall(r"<word[^>]*>(.*?)</word>", m[5])
            found.append((x0, y0, x1, y1, " ".join(words), len(words)))
        # Figure 1 fills the top of its page, down to its own caption.
        caption = max((y1 for _, _, _, y1, t, _ in found if t.startswith("Figure 1: ")), default=0)
        foot = min((y0 for _, y0, _, _, t, _ in found if t.startswith(FOOTER) and y0 > 650), default=1e9)
        out = []
        for x0, y0, x1, y1, text, n in found:
            if y0 > foot - 2:  # the footer is three pieces: title, date, number
                continue
            section = SECTIONS.get(text, section)
            kind = section
            if section == "body" and y1 <= caption:
                kind = "figure 1"
            elif section == "body" and re.match(r"^\d(\.\d)?\.? [A-Z]", text) and len(text) < 45:
                kind = "heading"
            out.append([KINDS.index(kind), round(x0), round((y0 + y1) / 2), round(x1), n])
        yield out


def count_again(text):
    lines = (l for l in text.splitlines() if not re.match(FOOTER + r"\s+July 1983\s+\d+$", l.strip()))
    return sum(len(l.split()) for l in lines)


if __name__ == "__main__":
    result = list(pages(open(sys.argv[1], encoding="utf8").read()))
    again = count_again(open(sys.argv[2], encoding="utf8").read())
    json.dump({"kinds": KINDS, "countedAgain": again, "pages": result}, sys.stdout, separators=(",", ":"))
    totals = {k: sum(l[4] for p in result for l in p if l[0] == i) for i, k in enumerate(KINDS)}
    print(totals, sum(totals.values()), "counted again:", again, file=sys.stderr)
