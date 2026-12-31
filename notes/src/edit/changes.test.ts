import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { compare, cuts, diff, patched, place, type Item } from "./changes.ts";

const SOURCE = `---
title: A note
---

First paragraph, with $x$ in it.

## Part

- one
- two
  goes on
- three

1. alpha
   - under alpha
2. beta

> A quote that
> runs on.

<details>
<summary>More</summary>

Inside the fold.

</details>

| a | b |
| - | - |
| 1 | 2 |

Last words.
`;
let n = 0;
const on = (old: string, more: Partial<Item>): Item => {
  const start = SOURCE.indexOf(old);
  assert.ok(start >= 0, old);
  return { id: String(n++), kind: "edit", start, length: old.length, old, before: SOURCE.slice(Math.max(0, start - 120), start), tag: "p", made: 0, ...more };
};
/** What git makes of the patch, which must be what we say the note becomes. */
function git(source: string, items: Item[]): string {
  const dir = mkdtempSync(path.join(tmpdir(), "edit-"));
  try {
    const c = cuts(items, source);
    writeFileSync(path.join(dir, "note.md"), source);
    writeFileSync(path.join(dir, "p.patch"), `${diff("note.md", source, c)}\n`);
    execFileSync("git", ["apply", "--whitespace=nowarn", "p.patch"], { cwd: dir, stdio: "pipe" });
    const out = readFileSync(path.join(dir, "note.md"), "utf8");
    assert.equal(out, patched(source, c));
    return out;
  } finally {
    rmSync(dir, { recursive: true });
  }
}

test("edits, additions and removals become one patch that git applies", () => {
  const out = git(SOURCE, [
    on("First paragraph, with $x$ in it.", { new: "First paragraph, with $y$ in it." }),
    on("First paragraph, with $x$ in it.", { kind: "insert", side: "after", new: "Second paragraph." }),
    on("two\n  goes on", { kind: "insert", side: "item", tag: "li", new: "two and a half" }),
    on("alpha", { kind: "insert", side: "item", tag: "li", new: "alpha again" }),
    on("three", { kind: "delete", tag: "li" }),
    on("1 ", { tag: "td", new: "10 " }),
    on("2 |", { tag: "td", new: "20 |" }),
    on("Last words.", { kind: "delete" }),
  ]);
  assert.match(out, /with \$y\$ in it\.\n\nSecond paragraph\.\n\n## Part/);
  assert.match(out, /- two\n {2}goes on\n- two and a half\n\n1\. alpha\n {3}- under alpha\n2\. alpha again\n2\. beta/);
  assert.match(out, /\| 10 \| 20 \|\n$/m);
  assert.doesNotMatch(out, /Last words/);
});

test("something added after a quote or a fold lands outside it, and inside when asked", () => {
  const quote = on("A quote that\n> runs on.", { kind: "insert", side: "after", new: "After it." });
  assert.match(git(SOURCE, [{ ...quote, out: true }]), /> runs on\.\n\nAfter it\.\n\n<details>/);
  assert.match(git(SOURCE, [{ ...quote, lead: "> " }]), /> runs on\.\n>\n> After it\.\n\n<details>/);
  assert.match(git(SOURCE, [on("1 ", { kind: "insert", side: "after", tag: "td", out: true, new: "Under the table." })]), /\| 1 \| 2 \|\n\nUnder the table\.\n\nLast/);
  assert.match(git(SOURCE, [on("alpha", { kind: "insert", side: "after", tag: "li", out: true, new: "After the list." })]), /2\. beta\n\nAfter the list\.\n\n> A/);
  const fold = on("Inside the fold.", { kind: "insert", side: "after", new: "More." });
  assert.match(git(SOURCE, [fold]), /Inside the fold\.\n\nMore\.\n\n<\/details>/);
  assert.match(git(SOURCE, [{ ...fold, out: true }]), /<\/details>\n\nMore\.\n\n\| a/);
});

test("what is added after a removed block takes its place", () => {
  const p = "First paragraph, with $x$ in it.";
  assert.match(git(SOURCE, [on(p, { kind: "delete" }), on(p, { kind: "insert", side: "after", new: "Another." })]), /---\n\nAnother\.\n\n## Part/);
});

test("a change finds its place after the note was changed around it", () => {
  const edit = on("Last words.", { new: "Final words." });
  const moved = SOURCE.replace("## Part\n", "## Part\n\nNew here.\n\nLast words.\n");
  const at = place(edit, moved);
  assert.equal(at.state, "here");
  assert.equal(at.start, moved.lastIndexOf("Last words."));
  assert.equal(place(edit, SOURCE.replace("Last words.", "Final words.")).state, "done");
  const other = place(on("First paragraph, with $x$ in it.", { new: "Opening paragraph, with $x$ in it." }), SOURCE.replace("with $x$ in it", "with $x$ inside it"));
  assert.equal(other.state, "changed");
  assert.equal(other.now, "First paragraph, with $x$ inside it.");
  assert.equal(place(on("Last words.", { kind: "delete" }), SOURCE.replace("\nLast words.\n", "")).state, "done");
  // Reworded and still there: the removal is not done.
  const long = "An old copy can also hide accesses to the page.";
  const gone = { ...on("Last words.", { kind: "delete" }), old: long, length: long.length };
  assert.equal(place(gone, SOURCE.replace("Last words.", "An old copy can also hide some accesses to the page.")).state, "changed");
  assert.equal(place({ ...gone, before: "- " }, SOURCE).state, "done");
  // Code is found whole, blank lines and all, and not by one line of it.
  const code = "```sh\ngrep TLB: /proc/interrupts\n```", now = "```sh\n# so far\n\ngrep TLB: /proc/interrupts\n```";
  const fence = place({ ...gone, kind: "edit", tag: "pre", old: code, length: code.length, new: "```sh\ncat /proc/interrupts\n```" }, `${SOURCE}\n${now}\n`);
  assert.equal(fence.state, "changed");
  assert.equal(fence.now, now);
  assert.equal(place(on("Inside the fold.", { kind: "comment", note: "?" }), "Nothing alike here.").state, "lost");
});

test("a change is shown by its words", () => {
  assert.deepEqual(compare("likely to fail again soon", "likely to break once more soon"), [["same", "likely to "], ["gone", "fail again"], ["new", "break once more"], ["same", " soon"]]);
  assert.deepEqual(compare("a b", "a b"), [["same", "a b"]]);
});

test("a file without a last newline keeps having none", () => {
  const bare = SOURCE.trimEnd();
  assert.ok(git(bare, [on("Last words.", { new: "The end." })]).endsWith("The end."));
});
