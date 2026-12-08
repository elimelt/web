// The IVF probe figure's model against an independent numpy run of IVF search
// on the item vectors themselves (export_figure.py writes figure-check.json):
// for every user, nprobe and k, the vectors scanned, how many of the exact
// top-k the IVF top-k contains, and whether it contains the held-out book.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/recommender-systems/retrieval-and-ranking-experiments");
const raw = JSON.parse(readFileSync(path.join(dir, "ivf-figure.json"), "utf8"));
const check = JSON.parse(readFileSync(path.join(dir, "figure-check.json"), "utf8"));
const m = await load("components/ivf-probe/model.ts");
const { render } = await load("components/ivf-probe/render.ts");
const d = m.decode(raw);

test("decodes the data: every probe order is a permutation of the lists", () => {
  assert.equal(d.users, 128);
  assert.equal(d.sizes.reduce((a, v) => a + v, 0), d.nItems);
  for (let u = 0; u < d.users; u++) {
    const seen = new Set(d.order.subarray(u * d.nlist, (u + 1) * d.nlist));
    assert.equal(seen.size, d.nlist);
  }
});

for (const p of check.ps)
  for (const k of check.ks)
    test(`matches numpy IVF search at nprobe ${p}, k ${k}`, () => {
      const found = check.found[`${p},${k}`];
      const held = check.held[`${p},${k}`];
      for (let u = 0; u < d.users; u++) {
        const r = m.queryUser(d, u, p, k);
        assert.equal(r.scanned, check.scanned[p][u], `scanned, user ${u}`);
        assert.equal(r.found, found[u], `found, user ${u}`);
        assert.equal(r.held, held[u], `held-out, user ${u}`);
        assert.equal(r.exactHeld, check.exactHeld[k][u], `exact held-out, user ${u}`);
      }
    });

test("probing every list reproduces exact search", () => {
  for (const k of d.ks) {
    const a = m.aggregate(d, d.nlist, k);
    assert.equal(a.recall, 1);
    assert.equal(a.held, a.exactHeld);
    assert.equal(a.scanned, d.nItems);
  }
});

test("recall and vectors scanned never fall as nprobe grows", () => {
  for (const k of d.ks) {
    const c = m.curve(d, k);
    for (let i = 1; i < c.length; i++) {
      assert.ok(c[i].recall >= c[i - 1].recall);
      assert.ok(c[i].scanned > c[i - 1].scanned);
    }
  }
});

test("bars: one per list in probe order, top-k hits add up to k", () => {
  const r = m.queryUser(d, 3, 8, 50);
  assert.equal(r.bars.length, d.nlist);
  assert.equal(r.bars.reduce((a, b) => a + b.hits, 0), 50);
  assert.equal(r.bars.filter((b) => b.probed).length, 8);
  assert.equal(r.bars.filter((b) => b.heldOut).length, 1);
  assert.equal(r.bars.filter((b) => b.probed).reduce((a, b) => a + b.hits, 0), r.found);
});

test("renders the default state with disabled controls", () => {
  const html = render({ base: "/x/" });
  assert.match(html, /<figure class="ivf" data-base="\/x\/">/);
  assert.match(html, /<input type="range" name="p"[^>]* disabled>/);
  assert.equal((html.match(/<svg /g) ?? []).length, 2);
  assert.ok(!html.includes("NaN"));
});
