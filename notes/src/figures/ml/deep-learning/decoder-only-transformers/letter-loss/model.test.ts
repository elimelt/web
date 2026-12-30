import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decode, losses } from "./model.ts";
import opening from "./opening.json" with { type: "json" };
import passages from "./passages.json" with { type: "json" };
import { ROOM, cells, readout, render } from "./render.ts";

const dir = new URL("../../../../../../content/ml/deep-learning/decoder-only-transformers-experiments/letter-loss/", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("reference.json", dir), "utf8")) as { model: "causal" | "none"; causal: boolean; text: string; loss: number[] }[];
const models = { causal: decode(readFileSync(new URL("causal.bin", dir))), none: decode(readFileSync(new URL("none.bin", dir))) };

test("both models, with the mask and without, give NumPy's losses", () => {
  for (const r of reference) {
    const got = losses(models[r.model], r.text, r.causal);
    assert.equal(got.length, r.loss.length);
    got.forEach((v, i) => assert.ok(Math.abs(v - r.loss[i]) < 1e-6, `${r.model} ${r.causal} ${i}: ${v} for ${r.loss[i]}`));
  }
});

test("the drawing at build time is what the models give", () => {
  assert.equal(passages[0], opening.text);
  losses(models.causal, opening.text, true).forEach((v, i) => assert.ok(Math.abs(v - opening.masked[i]) < 1e-4));
  losses(models.none, opening.text, false).forEach((v, i) => assert.ok(Math.abs(v - opening.open[i]) < 1e-4));
});

test("without the mask only the last prediction has a loss above 0.02, in every passage at full length", () => {
  for (const p of passages) {
    assert.equal(p.length, 65);
    const l = losses(models.none, p, false);
    assert.ok(l[63] > 0.9, p);
    assert.ok(Math.max(...l.slice(0, -1)) < 0.02);
  }
});

test("a letter's loss with the mask doesn't depend on what follows it", () => {
  const all = losses(models.causal, passages[1], true);
  for (const n of [2, 17, 50]) losses(models.causal, passages[1].slice(0, n), true).forEach((v, i) => assert.equal(v, all[i]));
});

test("one letter less raises the last loss of the first passage from 2.8 to 7.6, as the text says", () => {
  const last = (n: number) => losses(models.none, passages[0].slice(0, n + 1), false)[n - 1];
  assert.equal(last(64).toFixed(1), "2.8");
  assert.equal(last(63).toFixed(1), "7.6");
});

test("no bar above the text is cut off", () => {
  for (const p of passages) assert.ok(Math.max(...losses(models.causal, p, true)) < ROOM.up);
});

test("one letter read, and all of them", () => {
  for (const n of [2, 65]) {
    const seen = passages[0].slice(0, n);
    const view = { text: passages[0], masked: losses(models.causal, seen, true), open: losses(models.none, seen, false) };
    assert.equal(cells(view).match(/class="cell/g)!.length, 65);
    assert.equal(cells(view).match(/class="bar /g)!.length, 2 * (n - 1));
    assert.equal(cells(view).match(/class="cost"/g)!.length, 1);
    assert.doesNotMatch(readout(view), /NaN|undefined/);
  }
  assert.doesNotMatch(render(), /NaN|undefined/);
});
