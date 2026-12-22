// The LoRA rank figure's model against figure-check.json, which summarize.py
// computes in numpy (float64) from the raw results of lora_mlp.py, plus the
// trainable counts the harness recorded and invariants of the markup.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/training-systems/peft-and-preference-optimization-experiments");
const data = JSON.parse(readFileSync(path.join(dir, "lora-rank.json"), "utf8"));
const check = JSON.parse(readFileSync(path.join(dir, "figure-check.json"), "utf8"));
const m = await load("components/lora-rank/model.ts");
const draw = await load("components/lora-rank/draw.ts");
const { render } = await load("components/lora-rank/render.ts");

const close = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);

test("trainable counts: r(d+k) per adapted layer plus the head, as the harness counted", () => {
  data.ranks.forEach((r, k) => assert.equal(m.loraParams(data, r), data.params.lora[k], `rank ${r}`));
  const full = data.layers.reduce((n, L) => n + L.shape[0] * L.shape[1] + L.shape[1], 0) + data.params.head;
  assert.equal(full, data.params.full);
});

test("norm shares match numpy on the shipped singular values", () => {
  for (const layer of [0, 1]) {
    for (const r of [...data.ranks, 64]) {
      const ref = check.energy[`L${layer + 1}_r${r}`].rounded;
      const got = m.energySpread(data, layer, r);
      close(got.mean, ref.mean, 1e-9, `layer ${layer + 1} r ${r} mean`);
      close(got.min, ref.min, 1e-9, `layer ${layer + 1} r ${r} min`);
      close(got.max, ref.max, 1e-9, `layer ${layer + 1} r ${r} max`);
      // rounding the singular values to 4 significant digits moves the share by < 0.01 points
      close(got.mean, check.energy[`L${layer + 1}_r${r}`].raw.mean, 1e-4, `layer ${layer + 1} r ${r} vs raw`);
    }
  }
});

test("accuracy means and ranges match numpy", () => {
  data.ranks.forEach((r, k) => {
    const s = m.state(data, 0, k);
    close(s.lora.mean, check.acc[`lora${r}`].mean, 1e-12, `lora ${r}`);
    close(s.lora.min, check.acc[`lora${r}`].min, 0, `lora ${r} min`);
    close(s.lora.max, check.acc[`lora${r}`].max, 0, `lora ${r} max`);
    close(s.trunc.mean, check.acc[`trunc${r}`].mean, 1e-12, `trunc ${r}`);
  });
  close(m.spread(data.acc.full).mean, check.acc.full.mean, 1e-12, "full");
  close(m.spread(data.acc.head).mean, check.acc.head.mean, 1e-12, "head");
});

test("energy is monotone in r, reaches 1 at full rank, and stable rank matches numpy", () => {
  for (const layer of [0, 1]) {
    for (const sv of data.sv[layer]) {
      let prev = 0;
      for (let r = 1; r <= sv.length; r++) {
        const e = m.energy(sv, r);
        assert.ok(e >= prev - 1e-15);
        prev = e;
      }
      close(prev, 1, 1e-12, "full rank");
      for (let i = 1; i < sv.length; i++) assert.ok(sv[i] <= sv[i - 1], "descending");
    }
    const sr = m.spread(data.sv[layer].map((sv) => m.stableRank(sv)));
    close(sr.mean, check.stable_rank[layer].mean, 1e-3 * check.stable_rank[layer].mean, `stable rank layer ${layer + 1}`);
  }
});

test("render draws both spectra, every rank's points and one table row per rank, with no controls", () => {
  const html = render();
  assert.equal((html.match(/<svg /g) ?? []).length, data.layers.length + 2, "one spectrum per layer plus the accuracy chart, drawn wide and narrow");
  assert.equal((html.match(/class="lr-bar lr-top"/g) ?? []).length, draw.SPECTRUM_RANK * data.layers.length);
  assert.equal((html.match(/class="lr-bar( lr-top)?"/g) ?? []).length, draw.NBARS * data.layers.length);
  // a dot per rank for LoRA and for the cut update, plus head-only and full,
  // in each of the accuracy chart's two drawings
  assert.equal((html.match(/class="lr-dot /g) ?? []).length, 2 * (2 * data.ranks.length + 2));
  assert.equal((html.match(/<tbody>.*<\/tbody>/s)?.[0].match(/<tr>/g) ?? []).length, data.ranks.length);
  assert.ok(!/<(input|button|select)\b/.test(html), "a static figure has no controls");
  assert.ok(!html.includes("NaN") && !html.includes("undefined"));
});

test("the labelled values and shares are the ones the text cites, computed from the data", () => {
  const html = render();
  for (const [r, want] of [[4, "75.5%"], [8, "76.5%"]]) {
    const label = html.match(new RegExp(`data-rank="${r}"[^>]*>([^<]+)<`))?.[1];
    assert.equal(label, want, `LoRA r=${r} label`);
  }
  // top-8 shares of the full update, 56% and 67% in the text
  assert.match(html, /Layer 1[^<]*<\/text><text class="lr-note"[^>]*>top 8: 56% of/);
  assert.match(html, /Layer 2[^<]*<\/text><text class="lr-note"[^>]*>top 8: 67% of/);
  // the r=4 row: 7,493 trainable parameters, 2.8% of 268,037
  assert.match(html, /<th scope="row">4<\/th><td>7,493 <span class="lr-sub">\(2\.8%\)<\/span><\/td><td>75\.5%<\/td><td>58\.5%<\/td>/);
  assert.match(html, /full 77\.7%/);
  assert.match(html, /head only 68\.8%/);
});
