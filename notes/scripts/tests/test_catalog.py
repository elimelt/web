import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from catalog import check, corpus, edit, proposals, retired, taxonomy  # noqa: E402

NOTE = """---
title: {title}
category: Networks
tags:
  - routing
date: 2026-01-01
---

{body}
"""


class CatalogCase(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        # Findings name paths from the notes folder, so stand in for it.
        self.root = Path(directory.name).resolve()
        for module in (corpus, check):
            for name in ("ROOT", "CONTENT"):
                if hasattr(module, name):
                    old = getattr(module, name)
                    self.addCleanup(setattr, module, name, old)
        corpus.ROOT = check.ROOT = self.root
        corpus.CONTENT = self.root / "content"
        self.vocabulary = taxonomy.Taxonomy(
            {"Networks": taxonomy.Entry("x")}, {"routing": taxonomy.Entry("x")}
        )

    def write(self, name: str, body: str, title: str = "T") -> Path:
        path = self.root / "content" / f"{name}.md"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(NOTE.format(title=title, body=body), encoding="utf-8")
        return path

    def load(self) -> corpus.Corpus:
        return corpus.load(corpus.CONTENT)

    def errors(self, name: str) -> list[str]:
        note = self.load().by_id[name]
        return [f.rule for f in check.check_note(note, self.vocabulary) if f.level == "error"]


class CorpusTests(CatalogCase):
    def test_links_know_where_they_stand(self) -> None:
        for name in "bcdef":
            self.write(name, "Text.")
        self.write(
            "a",
            "One two [[b|the b]] four.\n\n```\n[[c]] in code\n```\n\n- [[c]]: a list of links\n"
            "- A sentence with [[d|d]] in it.\n\nInline `[[c]]` code.\n\n"
            "## Related notes\n\n- [[e]]\n\n### Deeper\n\n- [[f]]\n\n## After\n\n[[b]] again",
        )
        links = self.load().by_id["a"].links
        self.assertEqual(
            [(link.target, link.place) for link in links],
            [("b", "prose"), ("c", "list"), ("d", "prose"), ("e", "related"), ("f", "related"), ("b", "prose")],
        )
        self.assertLess(links[0].position, 0.2)
        self.assertGreater(links[-1].position, 0.8)

    def test_site_paths_are_links_and_downloads_are_not(self) -> None:
        self.write("x/b", "Text.")
        self.write("a", "The [other note](/x/b#part), [a file](/x/run.py), [a tag](/tags/routing), [gone](/x/c).")
        links = self.load().by_id["a"].links
        self.assertEqual([(link.target, link.resolved) for link in links], [("/x/b", "x/b"), ("/x/c", None)])

    def test_a_closing_list_counts_as_one_under_any_heading(self) -> None:
        for name in "bcde":
            self.write(name, "Text.")
        items = "- [[b]]: one\n- [[c]]: two\n  goes on\n- [the d](/d)\n"
        self.write("a", f"Text.\n\n## Topics\n\n{items}\n## Sources\n\n- A book")
        self.assertEqual({link.place for link in self.load().by_id["a"].links}, {"related"})
        self.write("a", f"Text.\n\n## Topics\n\n{items}\nThen text that uses [[e]].")
        self.assertEqual([link.place for link in self.load().by_id["a"].links], ["list"] * 3 + ["prose"])

    def test_targets_resolve_by_path_folder_alias_and_unique_name(self) -> None:
        self.write("x/index", "Hub")
        path = self.write("x/Deep", "Text")
        path.write_text(path.read_text().replace("date:", "aliases:\n  - old/deep\ndate:"))
        self.write("a", "[[x]] [[x/deep]] [[old/deep]] [[Deep#Part|part]] [[#Here]] [[nowhere]]")
        links = self.load().by_id["a"].links
        self.assertEqual(
            [link.resolved for link in links], ["x/index", "x/Deep", "x/Deep", "x/Deep", "a", None]
        )


class CheckTests(CatalogCase):
    def setUp(self) -> None:
        super().setUp()
        for name in "bcdefg":
            self.write(name, "Text.")

    def test_links_only_at_the_end_are_an_error(self) -> None:
        self.write("a", "Text.\n\n## Related notes\n\n- [[b]]\n- [[c]]")
        self.assertEqual(self.errors("a"), ["list"])

    def test_a_short_list_beside_links_in_the_text_is_fine(self) -> None:
        self.write("a", "Uses [[b|b]], [[c|c]] and [[d|d]].\n\n## Related notes\n\n- [[e]]\n- [[f]]")
        self.assertEqual(self.errors("a"), [])

    def test_a_note_without_links_is_fine(self) -> None:
        self.write("a", "A short note that stands alone.")
        self.assertEqual(self.errors("a"), [])

    def test_index_pages_may_list_links(self) -> None:
        self.write("x/index", "- [[b]]\n- [[c]]\n- [[d]]\n\n## Related\n\n- [[e]]\n- [[f]]\n- [[g]]")
        self.assertEqual(self.errors("x/index"), [])

    def test_unknown_tag_suggests_the_known_one(self) -> None:
        path = self.write("a", "Text.")
        edit.set_tags(path, ["Routings"])
        findings = check.check_note(self.load().by_id["a"], self.vocabulary)
        self.assertIn("did you mean routing?", findings[0].message)

    def test_a_tag_needs_enough_notes_unless_it_is_growing(self) -> None:
        for name in "bcdefg":
            edit.set_tags(self.root / "content" / f"{name}.md", ["routing"])
        tags = {"routing": taxonomy.Entry("x"), "lonely": taxonomy.Entry("x"), "new": taxonomy.Entry("x", "a series")}
        found = check.check_corpus(self.load(), taxonomy.Taxonomy({}, tags))
        self.assertEqual([f.message.split("'")[1] for f in found if f.level == "error"], ["lonely"])


class ProposalTests(CatalogCase):
    def setUp(self) -> None:
        super().setUp()
        for name in "bcde":
            self.write(name, "Text.")

    def test_weave_places_links_and_empties_the_list(self) -> None:
        path = self.write(
            "a",
            "A miss costs a page walk each time. See [[e|the e]] too.\n\n## Related notes\n\n"
            "- [[b]], for walks\n- [[c]]\n- [[e]]\n\n## Sources\n\n- A book",
        )
        items = [
            proposals.Proposal("a", "weave", "b", "why", "costs a page walk", "page walk"),
            proposals.Proposal("a", "drop", "c", "why"),
        ]
        notes = self.load()
        text, _ = proposals.weave(notes.by_id["a"], items, notes)
        self.assertIn("A miss costs a [[b|page walk]] each time.", text)
        self.assertNotIn("Related notes", text)
        self.assertIn("each time. See [[e|the e]] too.\n\n## Sources\n\n- A book", text)
        path.write_text(text)
        notes = self.load()
        self.assertEqual({proposals.status(item, notes) for item in items}, {"done"})

    def test_an_undecided_entry_stays_in_the_list(self) -> None:
        self.write("a", "Text with [[b|b]].\n\n## Related notes\n\n- [[b]]\n- [[d]]: still undecided")
        notes = self.load()
        text, _ = proposals.weave(notes.by_id["a"], [], notes)
        self.assertTrue(text.endswith("## Related notes\n\n- [[d]]: still undecided\n"))

    def test_reworded_text_is_reported_as_moved(self) -> None:
        self.write("a", "Entirely new words.")
        item = proposals.Proposal("a", "add", "b", "why", "the old words", "old")
        self.assertEqual(proposals.status(item, self.load()), "moved")

    def test_unlink_keeps_the_words(self) -> None:
        self.write("a", "It uses [[b|a walk]] here ([[b|walks]]) and there.")
        notes = self.load()
        text, _ = proposals.weave(notes.by_id["a"], [proposals.Proposal("a", "unlink", "b", "why")], notes)
        self.assertIn("It uses a walk here and there.", text)


class EditTests(CatalogCase):
    def test_only_the_named_field_changes(self) -> None:
        path = self.write("a", "tags:\n  - not frontmatter")
        before = path.read_text()
        edit.set_tags(path, ["x", "y"])
        edit.set_category(path, "Security")
        expected = before.replace("  - routing\n", "  - x\n  - y\n", 1).replace("Networks", "Security")
        self.assertEqual(path.read_text(), expected)
        edit.set_tags(path, [])
        edit.set_category(path, "")
        self.assertTrue(path.read_text().startswith("---\ntitle: T\ndate: 2026-01-01\n---"))


class RetiredTests(unittest.TestCase):
    def test_a_second_rename_moves_the_first_along(self) -> None:
        mapping = {"cats": "tags/felines"}
        retired.retire(mapping, "felines", "tags/animals")
        self.assertEqual(mapping, {"cats": "tags/animals", "felines": "tags/animals"})
        retired.revive(mapping, {"cats"})
        self.assertEqual(mapping, {"felines": "tags/animals"})


class RepositoryTests(unittest.TestCase):
    """The files that the tools read must stay readable."""

    def test_taxonomy_and_proposals_load(self) -> None:
        self.assertTrue(taxonomy.load().tags)
        items = proposals.load()
        self.assertTrue(all(item.do in proposals.KINDS and item.why for item in items))
        self.assertTrue(all(item.anchor in (item.to or item.at) for item in items if item.places_link))


if __name__ == "__main__":
    unittest.main()
