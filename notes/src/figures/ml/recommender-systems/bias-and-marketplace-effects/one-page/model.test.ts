import assert from "node:assert/strict";
import { test } from "node:test";
import { random } from "../ship-it/model.ts";
import { draft, votes } from "./model.ts";
import { firstClicks, liked, pageFor, rankings } from "./render.ts";

/** Algorithm 2 as the paper states it: the ranker with fewer picks goes next, a coin decides when level. */
function byTheBook(A: number[], B: number[], size: number, coin: () => boolean) {
  const page: { item: number; team: string }[] = [];
  let [a, b] = [0, 0];
  while (page.length < size) {
    const old = a < b || (a === b && coin());
    const item = (old ? A : B).find((x) => page.every((s) => s.item !== x))!;
    page.push({ item, team: old ? "old" : "new" });
    if (old) a++;
    else b++;
  }
  return page;
}

test("drafts like the paper's algorithm", () => {
  for (let seed = 1; seed < 200; seed++) {
    const [r, q] = [random(seed), random(seed)];
    assert.deepEqual(draft(rankings, 10, () => r() < 0.5), byTheBook(rankings.old, rankings.new, 10, () => q() < 0.5));
  }
});

test("the ranker that serves fewer people wins 51 to 49", () => {
  const [a, b, c] = [1, 2, 3];
  for (let seed = 1; seed < 50; seed++) {
    const r = random(seed);
    const page = draft({ old: [a, b, 4, 5], new: [b, c, 6, 7] }, 6, () => r() < 0.5);
    const total = { old: 0, new: 0 };
    for (const [want, people] of [[a, 49], [b, 49], [c, 2]]) {
      const v = votes(page, new Set([want]));
      total.old += v.old * people;
      total.new += v.new * people;
    }
    assert.deepEqual(total, { old: 49, new: 51 });
  }
});

test("the opening page's click is a book the reader liked next", () => {
  const clicks = [...firstClicks()];
  assert.equal(clicks.length, 1);
  assert.ok(liked.has(clicks[0]));
  assert.deepEqual(votes(pageFor(1), firstClicks()), { old: 0, new: 1 });
});
