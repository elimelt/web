import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./cases.json" with { type: "json" };
import { MOST, WORDS, clean, fewest, greedy, join, letters, play, size, type Pair } from "./model.ts";
import { boardHtml, totalHtml } from "./render.ts";

test("greedy and best agree with the printed Python and its exhaustive search", () => {
  for (const c of data.cases) {
    const words = c.words.split(" ");
    const g = greedy(words);
    assert.deepEqual([size(letters(words)), size(g.text), g.joins.map((j) => j.pair.join("")), fewest(words)], [c.start, c.greedy, c.merges, c.best], c.words);
  }
});

test("the order of the same three joins decides", () => {
  const go = (s: string) => play(clean(WORDS), s.split(",").map((p) => p.split(" ") as Pair));
  assert.deepEqual(go("r e,s i,e s").joins.map((j) => j.saved), [2, 2, 3]);
  assert.deepEqual(go("e s,r e,s i").joins.map((j) => j.saved), [4, 1, 1]);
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

test("byte-pair encoding's three merges save what the page says", () => {
  assert.deepEqual(greedy(clean(WORDS)).joins.map((j) => j.saved), [4, 1, 1]);
  assert.equal(size(greedy(clean(WORDS), 1).text), 17);
  assert.equal(greedy(["aaa"], 1).joins[0].saved, 1);
});

test("the result is judged only at the end", () => {
  const words = clean(WORDS);
  const say = (s: string) => totalHtml(play(words, s.split(",").filter(Boolean).map((p) => p.split(" ") as Pair)), fewest(words));
  assert.equal(say(""), "<b>21</b> symbols");
  assert.equal(say("r e,s i,e s"), "<b>14</b> symbols, the fewest possible");
  assert.equal(say("e s,r e,s i"), "<b>15</b> symbols, but 14 is possible");
});
