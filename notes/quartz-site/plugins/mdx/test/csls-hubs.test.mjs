// Checks the CSLS hubs model against a NumPy reference on the shipped
// similarity matrix (csls-hubs.gen.py writes the fixture: local densities and
// both top-10 lists of every note), k-occurrence against brute-force counting,
// the float16 decoder against known bit patterns, and the build markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/csls-hubs/model.ts");
const r = await load("components/csls-hubs/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const raw = JSON.parse(readFileSync(path.join(here, "../../../../content/ml/nlp/missing-link-discovery-csls-hubs/csls-hubs.json"), "utf8"));
const ref = JSON.parse(readFileSync(path.join(here, "csls-hubs.fixture.json"), "utf8"));
const c = m.decode(raw);
const a = m.analyze(c);

test("float16 decoding", () => {
  assert.equal(m.half(0x3c00), 1);
  assert.equal(m.half(0xc000), -2);
  assert.equal(m.half(0x3555), 0.333251953125);
  assert.equal(m.half(0x0001), 2 ** -24);
  assert.equal(m.half(0x7bff), 65504);
});

test("densities match NumPy", () => {
  assert.equal(c.n, ref.n);
  for (let i = 0; i < c.n; i++) assert.ok(Math.abs(a.r[i] - ref.r[i]) < 1e-9, `r[${i}]`);
});

test("both top-10 lists of every note match NumPy, up to exact ties", () => {
  let same = 0;
  for (const [name, lists, M] of [
    ["cos", a.listsCos, c.cos],
    ["csls", a.listsCsls, a.csls],
  ]) {
    for (let i = 0; i < c.n; i++) {
      const got = lists[i];
      const want = ref[name][i];
      for (let k = 0; k < m.K; k++) assert.ok(Math.abs(M[i * c.n + got[k]] - M[i * c.n + want[k]]) < 1e-9, `${name} ${i} rank ${k}`);
      if (got.join() === want.join()) same++;
    }
  }
  assert.ok(same >= 2 * c.n - 5, `${same} identical lists`);
});

test("CSLS follows the generator's formula", () => {
  for (const [i, j] of [[0, 1], [5, 200], [357, 3]]) {
    assert.ok(Math.abs(a.csls[i * c.n + j] - (2 * c.cos[i * c.n + j] - a.r[i] - a.r[j])) < 1e-12);
  }
});

test("k-occurrence matches brute-force counting", () => {
  for (const [name, N] of [
    ["cos", a.nCos],
    ["csls", a.nCsls],
  ]) {
    for (let j = 0; j < c.n; j++) {
      let count = 0;
      for (let i = 0; i < c.n; i++) if (ref[name][i].includes(j)) count++;
      assert.equal(N[j], count, `${name} N[${j}]`);
    }
    assert.equal(N.reduce((s, v) => s + v, 0), c.n * m.K);
  }
  for (const j of m.hubs(a.nCos, 6)) assert.equal(m.invaded(a.listsCos, j).length, a.nCos[j]);
});

test("CSLS shrinks the largest hubs and the skew", () => {
  assert.ok(Math.max(...a.nCsls) < Math.max(...a.nCos));
  assert.ok(m.skewness(a.nCsls) < m.skewness(a.nCos));
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({ src: "/x.json" });
  assert.match(html, /^<figure class="csls-hubs" data-src="\/x.json"/);
  assert.equal((html.match(/class="csls-hubs-row/g) ?? []).length, 20);
  assert.equal((html.match(/class="csls-hubs-hub[ "]/g) ?? []).length, 6);
  assert.equal((html.match(/class="csls-hubs-hist /g) ?? []).length, 2);
  const controls = html.match(/<(button|select)\b[^>]*>/g);
  assert.equal(controls.length, 27);
  for (const ctl of controls) assert.match(ctl, /disabled/);
});
