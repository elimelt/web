import assert from "node:assert/strict";
import { test } from "node:test";
import { H, SHIP, W, WORDS, inkWhere, pad, seeded, xor } from "./model.ts";
import { START, counts, ink, pictures, render } from "./render.ts";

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

test("ink where the picture has ink comes 1 minus the chance of the time", () => {
  for (const q of [0.5, 0.4]) {
    let [ink, paper] = [0, 0];
    for (let seed = 0; seed < 400; seed++) {
      const c = xor(SHIP, pad(seeded(seed), q));
      ink += inkWhere(SHIP, 1, c) / 400;
      paper += inkWhere(SHIP, 0, c) / 400;
    }
    // 400 pads of 384 and 1,152 pixels: standard errors 0.0013 and 0.0007.
    assert.ok(Math.abs(ink - (1 - q)) < 0.005, `${ink}`);
    assert.ok(Math.abs(paper - q) < 0.003, `${paper}`);
  }
});

test("the drawn path covers exactly the ink", () => {
  for (const p of Object.values(pictures(START))) {
    const seen = new Uint8Array(W * H);
    for (const [, x, y, n] of ink(p).matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let i = 0; i < +n; i++) seen[+y * W + +x + i] = 1;
    assert.deepEqual(seen, p);
  }
});

test("a blank picture says so instead of dividing by nothing", () => {
  assert.equal(counts({ ...START, first: new Uint8Array(W * H) }).ink, "none to count");
  assert.doesNotMatch(render(), /NaN|undefined/);
});
