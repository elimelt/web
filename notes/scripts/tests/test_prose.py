from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import prose


def names(body: str, level: str = "fix", rel: str = "systems/x.mdx") -> list[str]:
    with tempfile.TemporaryDirectory() as folder:
        was, prose.CONTENT = prose.CONTENT, Path(folder)
        try:
            path = Path(folder) / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('---\ntitle: "X"\n---\n\n' + body, encoding="utf-8")
            return [f[2] for f in prose.check(path)[0] if f[1] == level]
        finally:
            prose.CONTENT = was


class ProseTest(unittest.TestCase):
    def test_finds_staging_and_questions(self) -> None:
        self.assertEqual(names("Try to break the promise."), ["stage"])
        self.assertEqual(names("What must have been true of the slow calls?"), ["question"])
        self.assertEqual(names("## Which of k?"), ["question"])

    def test_leaves_code_maths_and_quotations_alone(self) -> None:
        self.assertEqual(names("```sh\n# can you find it?\n```\n\nIt runs `a ? b : c` and $x?$ and asks “who can read this?” here."), [])
        self.assertEqual(names("> A quoted question?\n"), [])

    def test_exercises_may_ask(self) -> None:
        self.assertEqual(names("What is the mean?", rel="math/probability/problems.mdx"), [])

    def test_plain_prose_is_clean(self) -> None:
        body = "A page of 64 calls is on time only if all 64 calls are, so its delay is set by the slowest call."
        self.assertEqual(names(body), [])
        self.assertEqual(names(body, "look"), [])

    def test_table_ranges_are_not_dashes(self) -> None:
        self.assertEqual(names("| Range | – |\n| --- | --- |\n| 1 – 2 | a |"), [])


if __name__ == "__main__":
    unittest.main()
