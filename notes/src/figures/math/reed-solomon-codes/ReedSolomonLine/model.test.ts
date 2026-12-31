import assert from "node:assert/strict";
import { test } from "node:test";
import { K, LINES, N, Q, SENT, agreement, parse, receive, same, word, type Word } from "./model.ts";
import { cells, render, tally, verdict } from "./render.ts";

test("two lines share at most one place, so codewords differ in at least five", () => {
  for (const a of LINES) for (const b of LINES) if (!same(a, b)) assert.ok(agreement(a, word(b)) <= K - 1);
  assert.deepEqual(word(SENT), [3, 5, 0, 2, 4, 6]);
});

test("over 3 * 8^5 words, the receiver finds the sent line whenever 2 errors + erasures <= 4, and never two lines", () => {
  const w: Word = Array(N).fill(null);
  // By symmetry, the first symbol only has to be right, wrong or erased.
  const go = (x: number): void => {
    if (x === N) {
      const r = receive(w);
      const accepted = LINES.filter((l) => agreement(l, w) >= r.needed);
      if (r.erasures <= N - K) assert.ok(accepted.length <= 1);
      const reach = 2 * r.errors + r.erasures <= N - K;
      assert.equal(r.found !== null && same(r.found, SENT), reach, w.join(" "));
      return;
    }
    for (const y of x === 0 ? [3, 0, Q] : [0, 1, 2, 3, 4, 5, 6, Q]) {
      w[x] = y === Q ? null : y;
      go(x + 1);
    }
  };
  go(0);
});

test("the states that the text names", () => {
  const at = (s: string) => receive(parse(s));
  assert.ok(same(at("- 5 - - 4 -").found!, SENT));
  assert.equal(at("- 5 - - 4 -").erasures, 4);
  const two = at("3 5 1 2 0 6");
  assert.deepEqual([two.errors, two.needed, ...two.through.map((l) => l.length)], [2, 4, 18, 23, 6, 1, 1, 0, 0]);
  assert.ok(same(two.found!, SENT));
  const mixed = at("- 5 0 - 1 6");
  assert.deepEqual([mixed.errors, mixed.erasures], [1, 2]);
  assert.ok(same(mixed.found!, SENT));
  const three = at("3 4 0 3 4 2");
  assert.equal(three.errors, 3);
  assert.deepEqual(three.found, [1, 3]);
});

test("the markup is finished without a script", () => {
  const html = render("3 5 0 2 4 6");
  assert.equal(html.match(/data-x=/g)!.length, N * Q);
  assert.equal(html.match(/tabindex="0"/g)!.length, 1);
  assert.equal(tally(receive(word(SENT))).match(/<i /g)!.length, 49);
  assert.equal(cells(word(SENT), receive(word(SENT))).filter((c) => c.pressed).length, N);
  assert.match(verdict(receive(parse("3 4 0 3 4 2"))), /wrong data, 1 and 4/);
  assert.match(verdict(receive(parse("- - - - - 6"))), /seven lines/);
});
