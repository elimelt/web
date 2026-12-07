// Checks the Huffman figure against an independent Python reference
// (content/systems/networks/0-foundation/information-theory-experiments/
// huffman_reference.py, heapq with the same tie-breaking), whose code lengths
// for the presets, seeded random texts and the byte counts of eight real files
// are in the fixture; against exhaustive search over all prefix-code length
// vectors for small alphabets; and against the source-coding bounds.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { load } from "./load.mjs";

const m = await load("components/huffman-builder/model.ts");
const r = await load("components/huffman-builder/render.ts");
const { PRESETS } = await load("components/huffman-builder/presets.ts");
const fixture = JSON.parse(readFileSync(new URL("./huffman-builder.fixture.json", import.meta.url)));
const results = JSON.parse(
  readFileSync(new URL("../../../../content/systems/networks/0-foundation/information-theory-experiments/results.json", import.meta.url)),
);

const leavesOf = (c) =>
  c.symbols
    .map((cp, i) => ({ sym: String.fromCodePoint(cp), count: c.counts[i] }))
    .sort((a, b) => a.count - b.count || a.sym.codePointAt(0) - b.sym.codePointAt(0));

test("code lengths, entropy and average length match the Python reference", () => {
  assert.ok(fixture.length >= 50);
  for (const c of fixture) {
    const h = m.huffman(leavesOf(c));
    const got = new Map(h.leaves.map((l, i) => [l.sym.codePointAt(0), h.lengths[i]]));
    c.symbols.forEach((cp, i) => assert.equal(got.get(cp), c.lengths[i], `${c.name} symbol ${cp}`));
    assert.ok(Math.abs(h.entropy - c.entropy) < 1e-9, c.name);
    assert.ok(Math.abs(h.average - c.average) < 1e-9, c.name);
  }
});

test("countSymbols on the preset texts gives the reference's counts", () => {
  for (const p of PRESETS) {
    const c = fixture.find((x) => x.name === `preset:${p.id}`);
    const leaves = m.countSymbols(p.text);
    assert.deepEqual(leaves, leavesOf(c));
  }
});

test("average length on the measured files equals the harness's huffman_bits_per_byte", () => {
  for (const f of results.files) {
    const c = fixture.find((x) => x.name === `file:${f.file}`);
    if (!c) continue;
    const h = m.huffman(leavesOf(c));
    assert.equal(Math.round(h.average * 1e4) / 1e4, f.huffman_bits_per_byte, f.file);
    assert.equal(Math.max(...h.lengths), f.huffman_max_length, f.file);
  }
});

test("Kraft equality, H <= L < H + 1, prefix-free codes and lossless round trip", () => {
  for (const c of fixture) {
    const h = m.huffman(leavesOf(c));
    // A single symbol still costs one bit (H = 0, L = 1), so the bounds need two or more.
    if (h.leaves.length < 2) continue;
    assert.ok(Math.abs(m.kraft(h.lengths) - 1) < 1e-12, c.name);
    assert.ok(h.average >= h.entropy - 1e-12 && h.average < h.entropy + 1, c.name);
    const sorted = [...h.codes].sort();
    for (let i = 1; i < sorted.length; i++) assert.ok(!sorted[i].startsWith(sorted[i - 1]), `${c.name}: prefix`);
  }
  for (const p of PRESETS) {
    const h = m.huffman(m.countSymbols(p.text));
    assert.equal(m.decode(h, m.encode(h, p.text)), p.text);
  }
  const dy = m.huffman(m.countSymbols(PRESETS.find((p) => p.id === "dyadic").text));
  assert.equal(dy.average, dy.entropy);
});

// Minimum of sum w_i l_i over integer length vectors with sum 2^-l_i <= 1
// (Kraft), by exhaustive search: the optimum over all prefix codes.
function bruteForce(w) {
  let best = Infinity;
  const l = new Array(w.length);
  const rec = (i, kraftSum, cost) => {
    if (kraftSum > 1 + 1e-12 || cost >= best) return;
    if (i === w.length) return void (best = cost);
    for (let len = 1; len <= w.length - 1; len++) {
      l[i] = len;
      rec(i + 1, kraftSum + 2 ** -len, cost + w[i] * len);
    }
  };
  rec(0, 0, 0);
  return best;
}

test("Huffman cost equals the exhaustive optimum for small alphabets", async () => {
  const { mulberry32 } = await load("shared/random.ts");
  const rand = mulberry32(7);
  for (let t = 0; t < 300; t++) {
    const n = 2 + Math.floor(rand() * 6);
    const w = Array.from({ length: n }, () => 1 + Math.floor(rand() * (rand() < 0.5 ? 5 : 100)));
    const leaves = w.map((count, i) => ({ sym: String.fromCharCode(65 + i), count })).sort((a, b) => a.count - b.count || a.sym.localeCompare(b.sym));
    const h = m.huffman(leaves);
    const cost = h.leaves.reduce((s, x, i) => s + x.count * h.lengths[i], 0);
    assert.equal(cost, bruteForce(w), JSON.stringify(w));
  }
});

test("partial codes grow from the last bit and end as the full codewords", () => {
  const h = m.huffman(m.countSymbols(PRESETS[0].text));
  const M = h.merges.length;
  assert.deepEqual(m.partialCodes(h, 0), h.codes.map(() => ""));
  assert.deepEqual(m.partialCodes(h, M), h.codes);
  for (let k = 1; k <= M; k++) {
    const a = m.partialCodes(h, k - 1), b = m.partialCodes(h, k);
    const under = new Set(m.leavesUnder(h, h.leaves.length + k - 1));
    b.forEach((code, i) => {
      if (under.has(i)) assert.equal(code.slice(1), a[i]);
      else assert.equal(code, a[i]);
      assert.ok(h.codes[i].endsWith(code));
    });
  }
  // merges never decrease in weight
  for (let k = 1; k < M; k++) assert.ok(h.merges[k].weight >= h.merges[k - 1].weight);
});

test("edge cases: one distinct character and empty text", () => {
  const one = m.huffman(m.countSymbols("zzzz"));
  assert.deepEqual(one.codes, ["0"]);
  assert.equal(one.entropy, 0);
  assert.equal(one.average, 1);
  assert.equal(m.decode(one, m.encode(one, "zzzz")), "zzzz");
  const none = m.huffman(m.countSymbols(""));
  assert.equal(none.total, 0);
  assert.equal(r.grid(none, 0), "");
  assert.match(r.render({ preset: "nope" }), /figure class="hb"/);
});

test("render: rows, header and SVG paths are consistent at every step", () => {
  for (const p of PRESETS) {
    const html = r.render({ preset: p.id });
    const h = m.huffman(m.countSymbols(p.text));
    assert.equal((html.match(/class="hb-code"/g) || []).length, h.leaves.length, p.id);
    assert.ok(html.includes(`max="${h.merges.length}"`));
    for (let k = 0; k <= h.merges.length; k++) {
      const g = r.grid(h, k);
      const paths = (g.match(/<path /g) || []).length;
      // one path per merge done, one stub per root of the current forest
      assert.equal(paths, k + (h.leaves.length - k), `${p.id} k=${k}`);
      assert.ok(!/NaN|undefined/.test(g));
    }
  }
});
