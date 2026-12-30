import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./pages.json" with { type: "json" };
import { PAGES, TOTAL, reads, words, wordsRead } from "./model.ts";

const of = (kind: string) => words((l) => l.kind === kind);

test("both ways of counting the paper's words agree, but for tokens like PL/1 that one of them splits", () => {
  assert.equal(TOTAL, 14145);
  assert.equal(data.countedAgain, 14126);
});

test("the first pass reads 832 words, and Figure 1 would add 112", () => {
  assert.equal(of("title") + of("abstract") + of("introduction") + of("heading") + of("conclusion"), 832);
  assert.equal(wordsRead("first"), 832);
  assert.equal(of("figure 1"), 112);
});

test("reading from the top to the foot of page 4 is twice as many words", () => {
  assert.equal(wordsRead("top"), 1683);
  assert.equal(PAGES.slice(0, 4).flat().reduce((n, l) => n + l.words, 0), 1683);
});

test("where the parts are", () => {
  const pagesOf = (kind: string) => [...new Set(PAGES.flat().filter((l) => l.kind === kind).map((l) => l.page))];
  assert.equal(PAGES.length, 27);
  assert.deepEqual(pagesOf("introduction"), [1, 2]);
  assert.deepEqual(pagesOf("figure 1"), [3]);
  assert.deepEqual(pagesOf("conclusion"), [24]);
  assert.deepEqual(pagesOf("references"), [24, 25, 26, 27]);
  assert.deepEqual(pagesOf("heading"), [2, 3, 7, 9, 10, 12, 13, 20]);
});

test("references are glanced at only in a first pass", () => {
  const ref = PAGES[24][0];
  assert.deepEqual([reads("first", ref), reads("top", ref)], ["glance", "skip"]);
});

test("without references and thanks, an hour means 218 words a minute", () => {
  assert.equal(Math.round((TOTAL - of("references") - of("acknowledgments")) / 60), 218);
});

test("page 3: the first pass reads one heading and leaves out Figure 1", () => {
  const read = PAGES[2].filter((l) => reads("first", l) === "read");
  assert.deepEqual(read.map((l) => l.kind), ["heading"]);
});
