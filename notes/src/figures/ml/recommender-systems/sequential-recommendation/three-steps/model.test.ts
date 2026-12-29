import assert from "node:assert/strict";
import { test } from "node:test";
import { STATES, best, scores, step } from "./model.ts";
import { START, sums, svg } from "./render.ts";
import reference from "./reference.json" with { type: "json" };

test("on unread books, the walks sum to 9/2 of a two-layer LightGCN's score in NumPy", () => {
  for (const c of reference) {
    const likes = Array.from({ length: c.users }, () => new Array<boolean>(c.items).fill(false));
    for (const [u, i] of c.edges) likes[u][i] = true;
    const g = { readers: likes.map((_, u) => `r${u}`), books: likes[0].map((_, i) => `b${i}`), likes };
    for (let u = 0; u < c.users; u++) {
      for (const s of scores(g, u)) if (!s.liked) assert.ok(Math.abs((2 / 9) * s.score - c.scores[u][s.book]) < 1e-9);
    }
  }
});

test("the text's weights: a book with 2 readers and one with 50, from a reader of two", () => {
  const likes = Array.from({ length: 51 }, (_, r) => [r < 2, r === 0 || r > 1]);
  const g = { readers: likes.map(String), books: ["a", "b"], likes };
  assert.ok(Math.abs(step(g, 0, 0) - 0.5) < 1e-12 && Math.abs(step(g, 0, 1) - 0.1) < 1e-12);
});

test("Persuasion wins with one voice against two, and loses once Ana has read more", () => {
  const a = scores(STATES.start);
  const names = STATES.start.books;
  assert.equal(names[best(a)!.book], "Persuasion");
  assert.equal(a[1].walks.length, 1);
  assert.equal(a[names.indexOf("It")].walks.length, 2);
  const b = scores(STATES["ana-reads-more"]);
  assert.notEqual(names[best(b)!.book], "Persuasion");
  assert.ok(b[1].score < a[1].score / 1.5);
});

test("the bars have room: no unread book passes a quarter on 20,000 random graphs", () => {
  let seed = 1;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let max = 0;
  for (let n = 0; n < 20_000; n++) {
    const p = rnd();
    const g = { ...STATES.start, likes: STATES.start.likes.map((r) => r.map(() => rnd() < p)) };
    for (const s of scores(g)) if (!s.liked) max = Math.max(max, s.score);
  }
  assert.ok(max <= 0.25 + 1e-9, String(max));
});

test("an empty graph still draws", () => {
  const g = { ...STATES.start, likes: STATES.start.likes.map((r) => r.map(() => false)) };
  assert.match(sums({ ...START, g }), /No walk/);
  assert.doesNotMatch(svg({ ...START, g }), /NaN|Infinity/);
});
