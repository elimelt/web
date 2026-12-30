import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { BEST, REQUESTS, ROOM, board, by, ideal, longestSilent, reused, total } from "./model.ts";
import { LRU, namesHead, render, rowsHtml, statusHtml } from "./render.ts";

/** Plays every possible game. */
function everyGame(drops: string[] = []): number[] {
  const b = board(drops);
  return b.over ? [reused(b)] : b.choices.flatMap((x) => everyGame([...drops, x]));
}

test("no game does better than the recorded best, and the recorded drops reach it", () => {
  assert.equal(Math.max(...everyGame()), BEST);
  assert.equal(reused(board(ideal())), BEST);
});

test("dropping the longest silent scores what the Python replay scored", () => {
  assert.equal(reused(board(by(longestSilent))), data.lru);
  assert.equal(LRU, data.lru);
});

test("memory is never overfull after a drop, and a hit needs an unbroken stay", () => {
  for (const rule of [longestSilent, (b: ReturnType<typeof board>) => b.choices.at(-1)!]) {
    const drops = by(rule);
    drops.forEach((_, i) => assert.ok(total(board(drops.slice(0, i))) > ROOM));
    const end = board(drops);
    assert.ok(total(end) <= ROOM);
    REQUESTS.forEach((r, k) => {
      const kept = end.stays.some((s) => s.who === r.who && s.from < k && s.to >= k && !(s.dropped && s.to < k));
      assert.equal(end.hits[k] > 0, kept);
    });
  }
});

test("a drop that isn't on offer changes nothing", () => assert.deepEqual(board(["nobody"]), board([])));

test("the figure starts on the finished LRU replay", () => {
  assert.match(render(), /LRU: 2k of 25k tokens reused.*The optimal choice reuses 8k/);
  assert.ok(!render().includes("more prompts to come"));
  assert.ok(!render().includes("idle for"));
});

test("the first board of your own offers a choice", () => {
  const b = board([]);
  assert.ok(b.choices.length > 1);
  assert.match(statusHtml(b, "own"), /Choose one to evict/);
  assert.match(namesHead(b), /idle for/);
  assert.match(rowsHtml(b), /11 more prompts to come/);
});
