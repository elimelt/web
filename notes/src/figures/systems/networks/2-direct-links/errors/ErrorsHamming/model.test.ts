import assert from "node:assert/strict";
import { test } from "node:test";
import * as m from "./model.ts";

const distance = (a: m.Word, b: m.Word) => a.reduce((n, x, i) => n + Number(x !== b[i]), 0);

test("the code words are 3 flips apart, 4 with the parity bit", () => {
  for (const [parity, want] of [[false, 3], [true, 4]] as const) {
    const all = Array.from({ length: 2048 }, (_, v) => m.protect(v, parity));
    let least = 99;
    for (let i = 0; i < 2048; i++) for (let j = 0; j < i; j++) least = Math.min(least, distance(all[i], all[j]));
    assert.equal(least, want);
    all.forEach((w, v) => assert.ok(m.syndrome(w) === 0 && m.read(w) === v));
  }
});

test("one flip: the receiver goes to the nearest code word, which is the one sent", () => {
  const all = Array.from({ length: 2048 }, (_, v) => m.protect(v, false));
  for (let p = 1; p < 16; p++) {
    const r = m.receive(new Set([p]), false);
    assert.equal(r.repair, p);
    assert.equal(m.read(r.after), m.VALUE);
    const near = all.filter((w) => distance(w, r.word) <= 1);
    assert.deepEqual(near, [r.after]);
    assert.equal(r.syndrome, m.CHECKS.reduce((s, c) => s + (m.holds(r.word, c) ? 0 : c), 0));
  }
  for (let p = 0; p < 16; p++) assert.equal(m.read(m.receive(new Set([p]), true).after), m.VALUE);
});

test("two flips: a third bit is broken, or with parity nothing is touched", () => {
  for (let a = 1; a < 16; a++) for (let b = 1; b < a; b++) {
    const r = m.receive(new Set([a, b]), false);
    assert.equal(r.repair, a ^ b);
    assert.ok(r.repair !== a && r.repair !== b);
    assert.equal(distance(r.sent, r.after), 3);
  }
  for (let a = 0; a < 16; a++) for (let b = 0; b < a; b++) {
    const r = m.receive(new Set([a, b]), true);
    assert.ok(r.refused && r.repair === null);
  }
});

test("every word of 15 places is a code word or one flip from one, and 1, 2, 3 pass together", () => {
  for (let v = 0; v < 32768; v++) {
    const w = [0, ...Array.from({ length: 15 }, (_, i) => (v >> i) & 1)];
    const s = m.syndrome(w);
    if (s) w[s] ^= 1;
    assert.equal(m.syndrome(w), 0);
  }
  const r = m.receive(new Set([1, 2, 3]), false);
  assert.ok(r.repair === null && m.read(r.after) !== m.VALUE);
});

for (const s of ["11", "11,6", "11,6/parity", "1,2,3"]) {
  const { flips, parity } = m.state(s);
  const r = m.receive(flips, parity);
  console.log(s, r.word.join(""), m.read(r.word), "repair", r.repair, m.read(r.after), r.refused);
}
