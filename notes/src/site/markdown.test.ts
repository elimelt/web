import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { CONTENT, corpus } from "./corpus.ts";
import { problems, remarkNotes } from "./markdown.ts";

type N = { type: string; value?: string; url?: string; children?: N[] };
const [here, there] = corpus().notes.filter((n) => !/(^|\/)index\.mdx?$/.test(n.file));
const target = there.file.replace(/\.mdx?$/, "");

/** The first block, written short: {kept together}, <link>, $maths$ and `code`. */
function read(source: string): string {
  const vfile = { path: path.join(CONTENT, here.file), value: source };
  const made = unified().use(remarkParse).use(remarkMath).use(remarkNotes as never);
  const tree = made.runSync(made.parse(source) as never, vfile as never) as unknown as N;
  const show = (n: N): string => {
    const inside = (n.children ?? []).map(show).join("");
    if (n.type === "whole") return `{${inside}}`;
    if (n.type === "link") return `<${inside}>`;
    if (n.type === "inlineMath") return `$${n.value}$`;
    if (n.type === "inlineCode") return `\`${n.value}\``;
    return n.value ?? inside;
  };
  return show(tree.children![0]);
}

test("a formula stays with the signs written against it", () => {
  assert.equal(read("Let $n$, then ($x_1$) and $k$-bit words, of $m$."), "Let {$n$,} then {($x_1$)} and {$k$-bit} words, of {$m$.}");
  assert.equal(read("Between $a$ and $b$ nothing changes"), "Between $a$ and $b$ nothing changes");
  const long = "$a + b + c + d + e + f + g + h + i + j$";
  assert.equal(read(`A long ${long}, may break`), `A long ${long}, may break`);
});

test("a link's words may hold code, emphasis and maths", () => {
  assert.equal(read(`See [[${target}|the \`fork\` call]], twice`), "See <the `fork` call>, twice");
  assert.equal(read(`[[${target}|one]] and [[${target}|\`two\`]] and [[${target}|three]].`), "<one> and <`two`> and <three>.");
  assert.equal(read(`[[${target}|*a* and $n$]]`), "<a and $n$>");
});

test("a link that would show as it is written stops the build", () => {
  const before = problems.length;
  read("Look at [[systems/networks/index and go on");
  assert.equal(problems.length, before + 1);
  problems.length = before;
});
