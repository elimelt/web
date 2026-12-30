import assert from "node:assert/strict";
import { test } from "node:test";
import { H, SHIP, W, WORDS, inkWhere, pad, seeded, xor } from "./model.ts";
import { START, count, ink, pictures, render } from "./render.ts";

const total = (p: Uint8Array) => p.reduce((s, v) => s + v, 0);

test("the pictures are whole, and the ship is a quarter ink", () => {
  assert.equal(SHIP.length, W * H);
  assert.equal(WORDS.length, W * H);
  assert.equal(total(SHIP), 384);
});

test("the pad undoes itself, and rows and columns agree", () => {
  for (const chance of [0, 13, 50, 100]) {
    const p = pictures({ ...START, chance });
    assert.deepEqual(xor(p.cipher, p.pad), p.first);
    assert.deepEqual(xor(p.cipher2, p.pad2), p.second);
    assert.deepEqual(p.sum2, p.sum);
    assert.equal(total(p.blank), 0);
  }
  assert.deepEqual(pictures({ ...START, chance: 0 }).cipher, SHIP);
  assert.deepEqual(pictures({ ...START, chance: 100 }).cipher, SHIP.map((v) => 1 - v));
});

test("picture ink given the cipher, against the chances in the text", () => {
  // Fair bits leave 1/4. With 40% it is 1/3 where the cipher is ink and 2/11 where it is paper.
  for (const [q, afterInk, afterPaper] of [[0.5, 1 / 4, 1 / 4], [0.4, 1 / 3, 2 / 11]]) {
    let [ink, paper] = [0, 0];
    for (let seed = 0; seed < 400; seed++) {
      const c = xor(SHIP, pad(seeded(seed), q));
      ink += inkWhere(c, 1, SHIP) / 400;
      paper += inkWhere(c, 0, SHIP) / 400;
    }
    // One pad strays by about 0.011, the average of 400 by 0.0006.
    assert.ok(Math.abs(ink - afterInk) < 0.003, `${ink}`);
    assert.ok(Math.abs(paper - afterPaper) < 0.003, `${paper}`);
  }
});

test("the drawn path covers exactly the ink", () => {
  for (const p of Object.values(pictures(START))) {
    const seen = new Uint8Array(W * H);
    for (const [, x, y, n] of ink(p).matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let i = 0; i < +n; i++) seen[+y * W + +x + i] = 1;
    assert.deepEqual(seen, p);
  }
});

test("the line of counts", () => {
  const words = (s: string) => s.replace(/<\/?b>/g, "");
  assert.equal(words(count(START, false)), "Ink in the picture: 25% of all pixels, 25% where the cipher is ink, 25% where the cipher is paper.");
  assert.equal(words(count({ ...START, chance: 40 }, false)), "Ink in the picture: 25% of all pixels, 33% where the cipher is ink, 18% where the cipher is paper.");
  assert.match(words(count({ ...START, chance: 0 }, true)), /picture 1: 25% of all pixels, 100% where cipher 1 is ink, 0% where cipher 1 is paper/);
  assert.match(count({ ...START, chance: 0, first: new Uint8Array(W * H) }, false), /the cipher has no ink/);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
