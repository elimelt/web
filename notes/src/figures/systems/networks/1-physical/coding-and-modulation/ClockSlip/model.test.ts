import assert from "node:assert/strict";
import { test } from "node:test";
import { BITS, encode, parse, run, sonet, type CodeId } from "./model.ts";
import { rows } from "./render.ts";

const CODES: CodeId[] = ["nrz", "nrzi", "manchester", "4b5b", "scrambled"];
const word = (v: number, n = BITS) => Array.from({ length: n }, (_, i) => (v >> (n - 1 - i)) & 1);
// A small generator, so the random words are the same in every run.
const random = (seed: number) => () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff);

test("with the sender's own clock every code returns the data", () => {
  const next = random(7);
  for (let i = 0; i < 3000; i++) for (const c of CODES) assert.ok(run(c, word(next() >> 6), 0).ok, c);
});

test("a flat run survives exactly while the drift over it is under half a symbol", () => {
  for (let e = -12; e <= 12; e++) {
    for (let n = 1; n <= BITS; n++) {
      const drift = (n * Math.abs(e)) / 100;
      if (Math.abs(drift - 0.5) < 1e-9 || drift > 1.4) continue;
      const bits = [...Array(n).fill(1), ...Array(BITS - n).fill(0).map((_, i) => i % 2)];
      const r = run("nrz", bits, e / 100);
      assert.equal(r.ok, drift < 0.5, `${n} at ${e}%`);
      if (!r.ok) assert.equal(r.read.length, BITS + Math.sign(e));
    }
  }
});

test("no data breaks Manchester or 4B/5B anywhere on the slider", () => {
  // Runs of 4B/5B depend on neighbouring codewords only, so triples of groups cover every word.
  for (let v = 0; v < 4096; v++) {
    const bits = [...word(v, 12), ...word(v, 12)];
    for (const e of [-0.12, 0.12]) for (const c of ["manchester", "4b5b"] as const) {
      const r = run(c, bits, e);
      assert.ok(r.ok, `${c} ${bits.join("")}`);
      assert.ok(r.flat[1] <= (c === "4b5b" ? 4 : 2));
    }
  }
});

test("SONET's sequence repeats after 127 bits, not before", () => {
  const s = sonet(254);
  assert.deepEqual(s.slice(0, 127), s.slice(127));
  assert.equal(s.slice(0, 127).reduce((a, b) => a + b), 64);
  assert.equal(s.slice(0, 14).join(""), "11111110000001");
});

test("what the text says of the figure's states", () => {
  const zeros = parse("0"), ones = parse("1".repeat(24));
  assert.equal(run("nrz", zeros, 0.05).read.length, 25);
  assert.ok(run("nrz", parse("000000001000000001000000"), 0.05).ok);
  assert.ok(!run("nrz", ones, 0.05).ok && run("nrzi", ones, 0.05).ok);
  assert.ok(!run("nrzi", zeros, 0.05).ok);
  // Zeros show the sequence; sending the sequence flattens the line.
  assert.ok(run("scrambled", zeros, 0.05).ok);
  assert.deepEqual(encode("scrambled", zeros), sonet(24));
  const attack = run("scrambled", sonet(24), 0.05);
  assert.equal(attack.flat[1], 24);
  assert.ok(!attack.ok);
  for (const c of ["nrz", "nrzi", "manchester", "4b5b"] as const) assert.ok(run(c, sonet(24), 0.05).ok, c);
  // The figure opens on all zeros, which only NRZ and NRZI misread.
  assert.deepEqual(CODES.map((c) => run(c, zeros, 0.05).ok), [false, false, true, true, true]);
  const mixed = parse("011010001101001110100101");
  assert.deepEqual(CODES.map((c) => run(c, mixed, 0.05).ok), [true, true, true, true, true]);
  assert.deepEqual(CODES.map((c) => run(c, ones, 0.05).ok), [false, true, true, true, true]);
});

test("the limits the text gives for 4B/5B and Manchester are where they start to fail", () => {
  const breaks = (c: CodeId, e: number) => Array.from({ length: 4096 }, (_, v) => [...word(v, 12), ...word(v, 12)]).some((b) => !run(c, b, e).ok);
  assert.deepEqual([breaks("4b5b", 0.124), breaks("4b5b", 0.126)], [false, true]);
  assert.deepEqual([breaks("manchester", 0.249), breaks("manchester", 0.251)], [false, true]);
});

test("the small print above a wave says what it is", () => {
  const html = rows(CODES, parse("0"), 5);
  assert.equal(html.split('class="cs-line"').length, 3);
  assert.equal(html.split('class="cs-print"').length, 3);
});
