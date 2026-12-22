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
  assert.equal(m.CONFIGS.length, 7);
});

// The static figure: one table row per configuration, each cell's value and
// bar drawn from configStats at K = 50, and one share bar per configuration
// plus the held-out books.
const cells = (html) => [...html.matchAll(/<td title="[^"]*"><span class="twtw-v">([^<]*)<\/span><span class="twtw-track"[^>]*><span class="twtw-bar" style="width:([\d.]+)%"/g)];

test("the static figure has one row per configuration with the model's recall@50", () => {
  const html = render();
  assert.doesNotMatch(html, /<button|<input|<select|disabled|NaN|undefined|Infinity/);
  assert.equal((html.match(/<tr class="twtw-group">/g) ?? []).length, 3);
  const k = d.ks.indexOf(50);
  const top = m.recallTop(d, k);
  const got = cells(html);
  assert.equal(got.length, 7 * 4);
  m.CONFIGS.forEach((c, i) => {
    const s = m.configStats(d, c, k);
    for (let j = 0; j < 4; j++) {
      const [, text, width] = got[i * 4 + j];
      assert.equal(text, `${(s.recall.mean[j] * 100).toFixed(1)}%`);
      assert.ok(Math.abs(Number(width) - (s.recall.mean[j] / top) * 100) < 0.01);
    }
  });
  // The prose's numbers at B = 256: all, head and tail recall@50.
  const row = (loss) => got.slice(m.CONFIGS.findIndex((c) => c.loss === loss && (loss === "full" || c.batch === 256)) * 4).slice(0, 4).map((g) => g[1]);
  assert.deepEqual(row("full"), ["31.4%", "15.9%", "7.0%", "14.7%"]);
  assert.deepEqual(row("inbatch").filter((_, j) => j !== 1), ["0.6%", "12.9%", "8.4%"]);
  assert.deepEqual(row("logq").filter((_, j) => j !== 1), ["31.9%", "7.0%", "15.2%"]);
  // Only the six in-batch rows carry the full-softmax reference tick.
  assert.equal((html.match(/class="twtw-ref"/g) ?? []).length, 6 * 4);
});

test("the share bars are the held-out books and the seven configurations' top-50 slots", () => {
  const html = render();
  const bars = [...html.matchAll(/<span class="twtw-sbar" role="img" aria-label="([^"]*)"/g)].map((x) => x[1]);
  assert.equal(bars.length, 8);
  assert.match(bars[0], /^Held-out books: head 20\.\d%/);
  // In-batch at B = 256 gives head books 0.7% of the top-50 slots, the full softmax 42.9%.
  assert.match(bars[1], /^Full softmax: head 42\.9%/);
  assert.match(bars[3], /^In-batch, B = 256: head 0\.7%, torso [\d.]+%, tail 88\.6%/);
});
