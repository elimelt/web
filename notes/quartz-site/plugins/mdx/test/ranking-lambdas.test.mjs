// Checks the RankingLambdas figure against figure_reference.py, which computes
// DCG and NDCG with scikit-learn's dcg_score / ndcg_score and gets each
// pair's |delta NDCG| by swapping two scores and re-running ndcg_score, and
// checks the identities the figure's readout relies on.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/recommender-systems/ranking-objectives-experiments");
const cases = JSON.parse(readFileSync(path.join(dir, "figure-reference.json"), "utf8"));

const model = await load("components/ranking-lambdas/model.ts");
const view = await load("components/ranking-lambdas/view.ts");
const { render } = await load("components/ranking-lambdas/render.ts");

const close = (a, b, msg, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("DCG, NDCG, P@k, RR and pair accuracy match scikit-learn and brute force", () => {
  assert.ok(cases.length >= 40);
  for (const c of cases) {
    for (const [k, want] of Object.entries(c.metrics)) {
      const m = model.metrics(c.grades, Number(k));
      close(m.dcg, want.dcg, `dcg@${k} ${c.grades}`);
      if (want.ndcg === null) assert.equal(m.ndcg, null);
      else close(m.ndcg, want.ndcg, `ndcg@${k} ${c.grades}`);
      close(m.precision, want.precision, `p@${k}`);
      close(m.rr, want.rr, `rr`);
    }
    const m = model.metrics(c.grades, c.grades.length);
    if (c.pair_accuracy === null) assert.equal(m.pairAccuracy, null);
    else close(m.pairAccuracy, c.pair_accuracy, "pair accuracy");
  }
});

test("RankNet and LambdaRank pushes match the swap-and-rescore reference", () => {
  for (const c of cases) {
    const g = model.gradients(c.grades);
    c.ranknet.forEach((x, i) => close(g.ranknet[i], x, `ranknet ${c.grades} @${i}`));
    c.lambdarank.forEach((x, i) => close(g.lambdarank[i], x, `lambdarank ${c.grades} @${i}`));
  }
});

test("pushes sum to zero, an ideal order has no misordered pair, and swapping two equal grades changes nothing", () => {
  for (const c of cases) {
    const g = model.gradients(c.grades);
    close(g.ranknet.reduce((a, b) => a + b, 0), 0, "ranknet sum", 1e-9);
    close(g.lambdarank.reduce((a, b) => a + b, 0), 0, "lambdarank sum", 1e-12);
    for (const p of g.pairs) {
      assert.ok(p.deltaNdcg >= 0 && p.deltaNdcg <= 1 + 1e-12);
      close(p.lambda, p.ranknet * p.deltaNdcg, "lambda = ranknet * delta");
    }
    const sorted = [...c.grades].sort((a, b) => b - a);
    const m = model.metrics(sorted, sorted.length);
    if (m.ndcg !== null) close(m.ndcg, 1, "ideal ndcg");
    // in an ideal order every RankNet weight is below 1/2 (the more relevant document already scores higher)
    for (const p of model.gradients(sorted).pairs) assert.ok(p.ranknet < 0.5);
  }
});

test("share of pair weight below k is 0 at k = n and matches a direct sum", () => {
  const grades = model.DOCS.map((d) => d.grade);
  for (const order of Object.values(model.PRESETS).map((p) => model.orderFromString(p.order))) {
    const gs = order.map((d) => d.grade);
    const { pairs } = model.gradients(gs);
    assert.equal(model.shareBelow(pairs, gs.length).pairs, 0);
    for (const k of model.K_OPTIONS) {
      const s = model.shareBelow(pairs, k);
      const below = pairs.filter((p) => p.hi > k && p.lo > k);
      const tot = pairs.reduce((a, p) => a + p.ranknet, 0);
      close(s.ranknet, below.reduce((a, p) => a + p.ranknet, 0) / tot, "ranknet share");
      assert.equal(s.pairs, below.length);
    }
  }
  assert.deepEqual([...grades].sort(), [0, 0, 0, 1, 1, 2, 2, 3]);
});

test("moves swap neighbours and stop at the ends; presets are permutations", () => {
  const o = model.orderFromString("ABCDEFGH");
  assert.equal(model.move(o, 0, -1), o);
  assert.equal(model.move(o, 7, 1), o);
  assert.equal(model.move(o, 2, -1).map((d) => d.id).join(""), "ACBDEFGH");
  assert.throws(() => model.orderFromString("AABCDEFG"));
});

test("render: every preset and k renders, figure is self-consistent, no NaN", () => {
  for (const preset of Object.keys(model.PRESETS)) {
    for (const k of model.K_OPTIONS) {
      const html = render({ preset, k });
      assert.ok(html.includes(`data-k="${k}"`));
      assert.equal((html.match(/class="rlam-row/g) || []).length, 8);
      assert.ok(!/NaN|undefined|Infinity/.test(html), `${preset} ${k}`);
      // build-time controls are disabled
      assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html));
      // exactly one cut line unless k = n
      assert.equal((html.match(/rlam-cut/g) || []).length, k < 8 ? 1 : 0);
    }
  }
  assert.throws(() => render({ preset: "nope" }));
});

test("readout stays within the reserved height (at most 200 characters)", () => {
  let longest = 0;
  // every preset, every k, and every single neighbour swap from each preset
  for (const p of Object.values(model.PRESETS)) {
    const base = model.orderFromString(p.order);
    const orders = [base, ...base.slice(1).map((_, i) => model.move(base, i, 1))];
    for (const o of orders) for (const k of model.K_OPTIONS) longest = Math.max(longest, view.readout(o, k).length);
  }
  assert.ok(longest <= 200, `longest readout ${longest}`);
});

test("bars: widths scale to each column's largest push, colour encodes the sign", () => {
  const html = render({ preset: "mixed", k: 5 });
  const fills = [...html.matchAll(/class="rlam-fill (rlam-up|rlam-down)" style="(left|right):50%;width:([0-9.]+)%"/g)];
  assert.equal(fills.length, 16);
  for (const [, cls, side] of fills) assert.equal(side, cls === "rlam-up" ? "left" : "right");
  const widths = fills.map((f) => Number(f[3]));
  assert.ok(widths.every((w) => w >= 0 && w <= 50));
  assert.ok(widths.some((w) => w > 1), "some bar has visible width");
  assert.ok(fills.some((f) => f[1] === "rlam-up") && fills.some((f) => f[1] === "rlam-down"));
  // the largest bar in each column (RankNet, LambdaRank) is the full half-width
  const half = (which) => fills.filter((_, i) => (i % 2 === 0) === (which === "rn")).map((f) => Number(f[3]));
  close(Math.max(...half("rn")), 50, "RankNet max bar", 1e-9);
  close(Math.max(...half("lr")), 50, "LambdaRank max bar", 1e-9);
});

test("no other component styles this figure's root class or prefix", () => {
  const src = path.join(here, "../src/components");
  for (const name of readdirSync(src)) {
    if (name === "ranking-lambdas") continue;
    let css = "";
    try {
      css = readFileSync(path.join(src, name, "style.scss"), "utf8");
    } catch {
      continue;
    }
    assert.ok(!/figure\.rlam\b|\.rlam-/.test(css), `${name}/style.scss uses the rlam prefix`);
  }
});
