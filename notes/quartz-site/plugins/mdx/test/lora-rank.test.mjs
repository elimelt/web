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

test("every state draws the same structure, so the figure never changes height", () => {
  const shape = (html) => [(html.match(/class="lr-tile"/g) ?? []).length, (html.match(/viewBox="[^"]+"/g) ?? []).join("|")];
  let first = null;
  for (const layer of [0, 1]) {
    for (let k = 0; k < data.ranks.length; k++) {
      const set = { layer, k };
      const html = draw.readout(data, set) + draw.spectrumChart(data, set) + draw.accuracyChart(data, set);
      const s = JSON.stringify(shape(html));
      first ??= s;
      assert.equal(s, first, `layer ${layer} rank ${data.ranks[k]}`);
      assert.ok(!html.includes("NaN") && !html.includes("undefined"), "no NaN");
      assert.equal((html.match(/class="lr-bar lr-top"/g) ?? []).length, data.ranks[k]);
      const label = data.ranks[k] === 1 ? "the first is highlighted" : `the first ${data.ranks[k]} are highlighted`;
      assert.ok(html.includes(label), `aria-label at rank ${data.ranks[k]}`);
    }
  }
});

test("render starts at the requested rank with controls disabled", () => {
  const html = render({ rank: 8 });
  assert.match(html, /data-k="3"/);
  assert.match(html, /<output name="r-out">8<\/output>/);
  assert.match(html, /aria-valuetext="rank 8"/);
  assert.ok((html.match(/ disabled/g) ?? []).length >= 3);
  assert.match(render(), /<output name="r-out">4<\/output>/);
});
