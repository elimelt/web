import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./cases.json" with { type: "json" };
import { MOST, WORDS, clean, fewest, greedy, join, letters, play, size, type Pair } from "./model.ts";
import { boardHtml, verdict } from "./render.ts";

test("greedy and best agree with the printed Python and its exhaustive search", () => {
  for (const c of data.cases) {
    const words = c.words.split(" ");
    const g = greedy(words);
    assert.deepEqual([size(letters(words)), size(g.text), g.joins.map((j) => j.pair.join("")), fewest(words)], [c.start, c.greedy, c.merges, c.best], c.words);
  }
});

test("the order of the same three joins decides", () => {
  const go = (s: string) => play(clean(WORDS), s.split(",").map((p) => p.split(" ") as Pair));
  assert.deepEqual(go("r e,s i,e s").joins.map((j) => j.count), [2, 2, 3]);
  assert.deepEqual(go("e s,r e,s i").joins.map((j) => j.count), [4, 1, 1]);
  assert.deepEqual(go("r e,s i,e s").text.map((w) => w.join(" ")), data["re+si+es"][1]);
  assert.deepEqual(go("e s,r e,s i").text.map((w) => w.join(" ")), data["es+re+si"][1]);
});

test("joins need whole symbols and don't overlap", () => {
  assert.deepEqual(join([["a", "a", "a"]], ["a", "a"]), [["aa", "a"]]);
  assert.deepEqual(join([["e", "i", "the", "r"]], ["i", "t"]), [["e", "i", "the", "r"]]);
});

test("odd input stays small and safe", () => {
  assert.deepEqual(clean(""), []);
  assert.deepEqual(clean("  42 !? "), []);
  assert.deepEqual(clean("It's <b>"), ["it", "s", "b"]);
  const many = clean("abcdefghijklmnopqrstuvwxyz ".repeat(20));
  assert.ok(many.length <= MOST.words && size(letters(many)) <= MOST.letters);
  assert.equal(fewest([]), 0);
  assert.equal(size(greedy(["a"]).text), 1);
  assert.equal(boardHtml(greedy([]), true), "");
});

test("the verdict fits the result", () => {
  const words = clean(WORDS);
  const say = (s: string) => verdict(play(words, s.split(",").filter(Boolean).map((p) => p.split(" ") as Pair)), greedy(words), fewest(words));
  assert.equal(say(""), "");
  assert.match(say("r e,s i,e s"), /^One fewer/);
  assert.equal(say("e s,r e,s i"), "14 is possible.");
});
