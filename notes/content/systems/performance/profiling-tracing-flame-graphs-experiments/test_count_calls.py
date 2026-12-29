"""Checks count_calls.py and the scan counts that the note reasons out.

    python test_count_calls.py     # from this directory

No Markdown library here. `scans` repeats, in a few lines, the order of events
read from Python-Markdown 3.11.4 (inlinepatterns.py, treeprocessors.py): three
patterns try every "[" in turn, each keeps its bracket table while it is given
the same string object, and an accepted link puts a placeholder in the text.
"""
import re

from count_calls import counted

BRACKET = re.compile(r"\[")
URL = re.compile(r"\]\([^)]*\)")


class Pattern:
    def __init__(self):
        self.seen = None

    def table(self, data):
        if self.seen is not data:
            self.seen = data
            self.scan(data)

    @staticmethod
    def scan(data):
        pass


def scans(data):
    """Scans by [text][label], by [text](url) and by [label], no label defined."""
    out = []
    for accepts_urls in (False, True, False):
        scan = counted(Pattern.scan, len)
        kind = type("P", (Pattern,), {"scan": staticmethod(scan)})()
        at = 0
        while m := BRACKET.search(data, at):
            kind.table(data)
            at = m.end()
            end = URL.search(data, at)
            if accepts_urls and end and "[" not in data[at:end.start()]:
                data = data[:m.start()] + "\x02" + data[end.end():]
                at = m.start() + 1
        out.append(scan.calls)
    return out


assert scans("no brackets") == [0, 0, 0]
assert scans(" and ".join(["[text](url)"] * 10)) == [1, 10, 0]
assert scans("see [[page]] and [[other]]") == [1, 1, 1]
assert scans("[a](b) and [[page]]") == [1, 2, 1]


calls = counted(lambda text: text.upper(), len)
assert [calls("ab"), calls("cde")] == ["AB", "CDE"]
assert (calls.calls, calls.work) == (2, 5)
print("counts agree")
