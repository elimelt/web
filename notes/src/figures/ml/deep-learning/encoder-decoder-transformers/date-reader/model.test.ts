import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { decode, encode, generate, position, read } from "./model.ts";
import { MAX, OPENING, linesHtml, outputHtml, readout, sourceHtml } from "./render.ts";
import opening from "./opening.json" with { type: "json" };

const dir = new URL("../../../../../../content/ml/deep-learning/encoder-decoder-transformers-experiments/", import.meta.url);
const model = decode(new Uint8Array(gunzipSync(readFileSync(new URL("figure/model.bin.gz", dir)))));
const json = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} and ${b}`);

test("the weights file holds the 61,280 parameters of the trained model", () => {
  assert.equal([...model.w.values()].reduce((n, a) => n + a.length, 0), 61_280);
  assert.equal(model.maxSrc, MAX);
  near(position(7, 32)[4], Math.sin(7 / 10000 ** (4 / 32)), 1e-15, "sine");
});

test("uncovered runs match xattn_lab.py's incremental NumPy decoder", () => {
  const { checks } = JSON.parse(gunzipSync(readFileSync(new URL("figure/figure-check.json.gz", dir))).toString("utf8"));
  for (const c of checks) {
    const run = generate(model, encode(model, c.text).ids);
    assert.deepEqual(run.out, c.out);
    run.p.forEach((p, t) => near(p, c.top[t][0][1], 1e-6, `${c.text} p${t}`));
    run.cross.forEach((layer, l) => layer.forEach((head, h) => head.forEach((row, t) => row.forEach((w, j) => near(w, c.cross[l][h][t][j], 1e-6, `${c.text} ${l}.${h}.${t}.${j}`)))));
  }
});

test("covered runs match cover.py's batched NumPy decoder", () => {
  for (const c of json("examples.json")) {
    const view = read(model, c.source, c.hide);
    assert.equal(view.out.join(""), c.output, c.source);
    c.look.forEach((row: number[], t: number) => row.forEach((w, j) => near(view.weights[t][j], w, 0.000051, `${c.source} ${t}.${j}`)));
  }
});

test("the opening state is what the model computes", () => {
  assert.deepEqual(read(model, OPENING), opening);
});

const writes = (text: string, covered: number[] = []) => read(model, text, covered).out.join("");
const month = [3, 4, 5, 6, 7, 8, 9, 10];

test("the text's claims about single dates", () => {
  assert.equal(writes(OPENING), "2026-12-08");
  assert.equal(writes(OPENING, [12]), "2026-12-08");
  assert.equal(writes(OPENING, [14]), "2006-12-08");
  assert.equal(writes(OPENING, month), "2026-04-08");
  assert.equal(writes("31 Feb 2026"), "2026-02-31");
  assert.equal(writes("December 2026 8"), "2068-12-20");
  assert.equal(writes("July 13, 2017"), "2017-07-13");
  assert.equal(writes("Thursday, July 13, 2017"), "2017-07-31");
});

test("two letters never change the month, and three do in two ways", () => {
  const n = OPENING.length;
  const breaks: string[] = [];
  for (let a = 0; a < n; a++)
    for (let b = a; b < n; b++)
      for (let c = b; c < n; c++) {
        if (writes(OPENING, [a, b, c]).slice(5, 7) !== "12") breaks.push([a, b, c].map((j) => OPENING[j]).join(""));
      }
  assert.deepEqual(breaks, ["Dzm", "Dzb"]);
  // They are the letters that the 2 of 12 looks at most.
  const row = read(model, OPENING).weights[6];
  const top = row.map((w, j) => [w, OPENING[j]] as const).sort((x, y) => y[0] - x[0]);
  assert.deepEqual(top.slice(0, 4).map(([, c]) => c), ["D", "z", "m", "b"]);
});

test("rows of weights add up to one, with nothing on covered letters", () => {
  const view = read(model, OPENING, month);
  for (const row of view.weights) {
    near(row.reduce((s, w) => s + w, 0), 1, 0.01, "row");
    month.forEach((j) => assert.equal(row[j], 0));
  }
});

test("odd input: nothing, everything covered, unknown letters, too long", () => {
  for (const [text, covered] of [["", []], [OPENING, [...OPENING].map((_, i) => i)], ["☃", []], ["8".repeat(200), []], ["   ", [1]]] as [string, number[]][]) {
    const view = read(model, text, covered);
    assert.ok(view.src.length <= MAX);
    const html = sourceHtml(view, 0, 0, true) + outputHtml(view, 0, true) + linesHtml(view, 0) + readout(view, 0);
    assert.ok(!/undefined|NaN/.test(html), html);
  }
  assert.deepEqual(encode(model, "8 Dec 2026 ☃").dropped, ["☃"]);
});
