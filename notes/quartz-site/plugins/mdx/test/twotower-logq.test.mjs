// The two-tower logQ figure's model against numpy (export_figure.py writes
// figure-check.json from every run's uncapped per-user ranks): recall@K by
// popularity bucket and the bucket shares of the top-K slots, for every run and K.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/recommender-systems/two-tower-retrieval-experiments");
const raw = JSON.parse(readFileSync(path.join(dir, "twotower-figure.json"), "utf8"));
const check = JSON.parse(readFileSync(path.join(dir, "figure-check.json"), "utf8"));
const m = await load("components/twotower-logq/model.ts");
const { render } = await load("components/twotower-logq/render.ts");
const d = m.decode(raw);

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-12, `${msg}: ${a} vs ${b}`);

test("decodes 21 runs over the same users", () => {
  assert.equal(d.users, check.users);
  assert.equal(d.runs.size, 21);
  assert.deepEqual(d.ks, check.ks);
  for (let j = 0; j < 3; j++) close(d.heldCount[j] / d.users, check.heldShare[j], `held share ${j}`);
  assert.equal(d.bucketBooks.reduce((a, v) => a + v, 0), 10000);
});

test("2-bit packing round-trips", () => {
  const codes = [0, 1, 2, 3, 3, 2, 1];
  const bytes = [0 | (1 << 2) | (2 << 4) | (3 << 6), 3 | (2 << 2) | (1 << 4)];
  const b64 = Buffer.from(bytes).toString("base64");
  assert.deepEqual([...m.unpack2(b64, codes.length)], codes);
});

for (const key of Object.keys(check.recall))
  test(`matches numpy for run ${key}`, () => {
    for (let k = 0; k < d.ks.length; k++) {
      const K = String(d.ks[k]);
      const r = m.runStats(d, key, k);
      check.recall[key][K].forEach((v, j) => close(r.recall[j], v, `recall@${K} [${j}]`));
      check.share[key][K].forEach((v, j) => close(r.share[j], v, `share@${K} [${j}]`));
    }
  });

test("recall never falls as K grows, and all-user recall is the users' weighted mean", () => {
  for (const key of d.runs.keys()) {
    let prev = null;
    for (let k = 0; k < d.ks.length; k++) {
      const r = m.runStats(d, key, k);
      const w = r.recall.slice(0, 3).reduce((a, v, j) => a + v * d.heldCount[j], 0) / d.users;
      close(w, r.recall[3], `${key} weighted`);
      close(r.share.reduce((a, v) => a + v, 0), 1, `${key} shares sum`);
      if (prev) r.recall.forEach((v, j) => assert.ok(v >= prev[j]));
      prev = r.recall;
    }
  }
});

test("seed spread brackets the mean, and full softmax ignores the batch setting", () => {
  for (const loss of ["full", "inbatch", "logq"])
    for (const batch of m.BATCHES)
      for (let k = 0; k < d.ks.length; k++) {
        const c = m.configStats(d, { loss, batch }, k);
        c.recall.mean.forEach((v, j) => assert.ok(c.recall.min[j] <= v + 1e-12 && v <= c.recall.max[j] + 1e-12));
        if (loss === "full") assert.deepEqual(c, m.configStats(d, { loss, batch: 64 }, k));
        assert.ok(m.recallTop(d, k) >= Math.max(...c.recall.max));
      }
});

test("the build renders the figure with every part and disabled controls", () => {
  const html = render({ base: "/x/" });
  for (const p of ["status", "chart", "readout", "shares"]) assert.ok(html.includes(`data-part="${p}"`), p);
  assert.ok(html.includes('data-base="/x/"'));
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 9);
  for (const b of buttons) assert.ok(b.includes("disabled"));
  assert.ok(!html.includes("NaN") && !html.includes("undefined"));
});
