// Checks the line-code figure against independent references: Manchester as
// the XOR of NRZ data with the clock, NRZI and 4B/5B by decoding, the 4B/5B
// run-length bound by exhaustive search over codeword pairs, and the longest
// gap by sampling the waveform on a fine grid.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/line-code-waves/model.ts");
const r = await load("components/line-code-waves/render.ts");

let seed = 11;
const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) >>> 16) & 1;
const randomBits = (n) => Array.from({ length: n }, rand);

test("Manchester is NRZ data XOR a clock that is high then low in each bit", () => {
  for (let t = 0; t < 200; t++) {
    const bits = randomBits(4 + (t % 17));
    const clock = bits.flatMap(() => [1, 0]);
    const doubled = bits.flatMap((b) => [b, b]);
    assert.deepEqual(m.manchester(bits).levels, doubled.map((b, i) => b ^ clock[i]));
  }
});

test("NRZI decodes back to the data: a level change is a 1", () => {
  for (let t = 0; t < 200; t++) {
    const bits = randomBits(1 + (t % 23));
    const lv = m.nrzi(bits).levels;
    const decoded = lv.map((l, i) => l ^ (i ? lv[i - 1] : 0));
    assert.deepEqual(decoded, bits);
  }
});

test("4B/5B is a bijection onto 16 codewords with the run-length rule", () => {
  const table = m.FOUR_B_FIVE_B;
  assert.equal(new Set(table).size, 16);
  assert.deepEqual([table[0], table[1], table[2]], ["11110", "01001", "10100"]);
  for (const w of table) {
    assert.ok(!w.startsWith("00"), `${w} has two leading zeros`);
    assert.ok(!w.endsWith("000"), `${w} has three trailing zeros`);
  }
  // Exhaustively, no concatenation of two codewords has four zeros in a row.
  let longest = 0;
  for (const a of table)
    for (const b of table) longest = Math.max(longest, ...(a + b).split("1").map((z) => z.length));
  assert.equal(longest, 3);
});

test("4B/5B + NRZI decodes back to the data and never goes 4 code bits without a transition", () => {
  const inverse = new Map(m.FOUR_B_FIVE_B.map((w, v) => [w, v]));
  for (let t = 0; t < 300; t++) {
    const bits = randomBits(4 * (1 + (t % 6)));
    const s = m.fourBFiveB(bits);
    const code = s.levels.map((l, i) => l ^ (i ? s.levels[i - 1] : 0)).join("");
    const back = code.match(/.{5}/g).flatMap((w) => {
      const v = inverse.get(w);
      return [(v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1];
    });
    assert.deepEqual(back, bits);
    const tr = m.transitions(s);
    for (let i = 1; i < tr.length; i++) assert.ok(tr[i] - tr[i - 1] <= 4 * 0.8 + 1e-9);
  }
});

// Longest constant stretch found by sampling the waveform every 1/40 bit.
function sampledGap(s) {
  const step = 1 / 40;
  const total = s.levels.length * s.width;
  const at = (t) => s.levels[Math.min(s.levels.length - 1, Math.floor(t / s.width + 1e-9))];
  let best = 0, run = 0, prev = null;
  for (let t = step / 2; t < total; t += step) {
    const l = at(t);
    run = l === prev ? run + step : step;
    prev = l;
    best = Math.max(best, run);
  }
  return best;
}

test("longest gap agrees with a sampled waveform", () => {
  for (const code of ["nrz", "nrzi", "manchester", "4b5b"])
    for (let t = 0; t < 100; t++) {
      const s = m.encode(code, randomBits(4 * (1 + (t % 5))));
      const [g0, g1] = m.longestGap(s);
      assert.ok(Math.abs(g1 - g0 - sampledGap(s)) < 0.03, `${code}: ${g1 - g0} vs ${sampledGap(s)}`);
    }
});

test("the presets show what the note says", () => {
  const gap = (code, text) => {
    const [a, b] = m.longestGap(m.encode(code, m.parseBits(text).bits));
    return Math.round((b - a) * 100) / 100;
  };
  assert.equal(gap("nrz", m.PRESETS.zeros), 16);
  assert.equal(gap("nrzi", m.PRESETS.zeros), 16);
  assert.equal(gap("nrzi", m.PRESETS.ones), 1);
  assert.equal(gap("manchester", m.PRESETS.zeros), 0.5);
  assert.equal(gap("4b5b", m.PRESETS.zeros), 1.6);
  assert.equal(m.elementsPerBit(m.encode("4b5b", [0, 0, 0, 0])), 1.25);
});

test("parses, pads and rejects input", () => {
  assert.deepEqual(m.parseBits("01 1"), { bits: [0, 1, 1, 0], padded: 1, truncated: false });
  assert.equal(m.parseBits("0121"), null);
  assert.equal(m.parseBits("  "), null);
  assert.equal(m.parseBits("1".repeat(25)).bits.length, 20);
  assert.equal(m.parseBits("1".repeat(25)).truncated, true);
});

test("renders a finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.equal((html.match(/class="lcw-row"/g) || []).length, 4);
  assert.equal((html.match(/<path class="lcw-line"/g) || []).length, 4);
  assert.ok(!/<(button|input)(?![^>]*disabled)/.test(html));
  assert.match(html, /value="0110 0000 0000 1101"/);
  assert.ok(!/NaN|undefined/.test(html));
});
