// Checks the padding-pruning figure against an independent reference and the
// raw benchmark output: the pruning rule and the encoder cost lookup must match
// pruning_reference.py (exact fractions, numpy.interp) case by case, the cost
// summary must match medians recomputed from the raw runs, and the charts must
// keep their labels inside the viewBox.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/pad-prune/model.ts");
const r = await load("components/pad-prune/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "pad-prune.fixture.json"), "utf8"));
const expDir = path.join(here, "../../../../content/ml/serving-systems/padded-encoder-decoder-experiments");

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};

test("pruning plans match the Python reference", () => {
  assert.ok(fixture.length > 400);
  for (const c of fixture) {
    const param = c.strategy === "percent" ? c.param / 100 : c.param;
    const p = m.plan(c.clip, c.strategy, param);
    const want = { content: c.content, keepAfter: c.keepAfter, keepEnd: c.keepEnd, cut: c.cut, kept: c.kept, applied: c.applied };
    assert.deepEqual(p, want, `${c.strategy} ${c.param} at ${c.clip} s`);
    ["tiny", "base", "small"].forEach((model, i) => {
      assert.ok(Math.abs(m.encoderMs(model, p.kept) - c.ms[i]) < 1e-3, `${model} ms at ${p.kept}`);
    });
  }
});

test("plans conserve the window and respect the minimum cut", () => {
  for (let clip = 1; clip <= 30; clip += 0.5) {
    for (const [strategy, param] of [["none", 0], ["fixed", 0], ["fixed", 50], ["fixed", 250], ["percent", 0], ["percent", 0.2], ["percent", 0.5]]) {
      const p = m.plan(clip, strategy, param);
      assert.equal(p.content + p.keepAfter + p.keepEnd + p.cut, m.N_CTX);
      assert.equal(p.kept, m.N_CTX - p.cut);
      assert.ok(p.cut === 0 || p.cut >= m.MIN_CUT);
      assert.equal(p.content, Math.min(1500, Math.ceil(clip * 50 - 1e-9)));
    }
  }
  // The examples the note's prose uses.
  assert.equal(m.plan(5, "fixed", 50).kept, 350);
  assert.equal(m.plan(10, "percent", 0.2).kept, 700);
  assert.equal(m.plan(29, "fixed", 50).applied, false);
});

test("the cost summary matches medians recomputed from the raw runs", () => {
  for (const model of m.MODELS) {
    const raw = JSON.parse(readFileSync(path.join(expDir, "raw", `enc-${model}.json`), "utf8"));
    const c = m.COST[model];
    assert.equal(c.T.length, Object.keys(raw.blocks).length);
    c.T.forEach((T, i) => {
      const runs = raw.blocks[String(T)].map((x) => x * 1e3);
      assert.ok(Math.abs(c.median[i] - median(runs)) <= 0.051, `${model} median at ${T}`);
      assert.ok(Math.abs(c.min[i] - Math.min(...runs)) <= 0.051);
      assert.ok(Math.abs(c.max[i] - Math.max(...runs)) <= 0.051);
      assert.equal(m.blocksMs(model, T), c.median[i]);
    });
    assert.ok(Math.abs(c.stem - median(raw.stem["1500"].map((x) => x * 1e3))) <= 0.051);
    // Cost grows with the positions processed, so pruning never slows the encoder.
    for (let T = 1; T < 1500; T += 7) assert.ok(m.blocksMs(model, T + 7) >= m.blocksMs(model, T));
  }
});

test("panels keep labels inside the viewBox without collisions", () => {
  for (const panel of r.PANELS) {
    const svg = r.panelSvg(panel);
    // The stylesheet's sizes; a phone shows one panel per row at about the same scale.
    for (const scale of [1, 1.1]) {
      const boxes = texts(svg, { "padprn-tick": 11 * scale, "padprn-axis": 11.5 * scale });
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${panel.strategy} overflow at ${scale}`);
      assert.deepEqual(overlaps(boxes, 1), [], `${panel.strategy} labels collide at ${scale}`);
    }
  }
});

test("the static figure draws every strategy's windows and speedup curves from the model", () => {
  const html = r.render({ caption: "c" });
  assert.doesNotMatch(html, /<button|<input|<select|disabled|NaN|undefined|Infinity/);
  assert.equal((html.match(/<svg /g) ?? []).length, 2);
  assert.equal((html.match(/class="padprn-frame"/g) ?? []).length, 2 * r.STRIP_CLIPS.length);
  assert.equal((html.match(/<path class="padprn-line /g) ?? []).length, 2 * m.MODELS.length);
  assert.match(html, /<figcaption>c<\/figcaption>/);
  // The prose's examples: k = 50 keeps 350 of a 5 s clip and leaves 29 s unpruned; p = 0.2 keeps 700 of 10 s.
  const [fixed, percent] = r.PANELS.map((p) => r.strips(p));
  assert.match(fixed, />5 s<\/text>[^]*?>350 kept</);
  assert.match(fixed, />29 s<\/text>[^]*?>not pruned</);
  assert.match(percent, />10 s<\/text>[^]*?>700 kept</);
  // Strip segments add up to the window.
  for (const panel of r.PANELS)
    for (const p of r.stripPlans(panel)) assert.equal(p.content + p.keepAfter + p.cut + p.keepEnd, m.N_CTX);
  // Every curve point is the model's speedup for that clip's plan, and the axis holds them all.
  const top = r.yMax();
  for (const panel of r.PANELS)
    for (const model of m.MODELS)
      for (const c of r.CLIPS) {
        const v = r.curvePoint(panel, model, c);
        assert.equal(v, m.speedup(model, m.plan(c, panel.strategy, panel.param).kept));
        assert.ok(v >= 1 - 1e-12 && v <= top);
      }
  // The chart's path for base under k = 50 starts at the 1 s speedup.
  const base = r.chart(r.PANELS[0]).match(/<path class="padprn-line padprn-m1" d="M([\d.]+) ([\d.]+)/);
  const y = 272 - (r.curvePoint(r.PANELS[0], "base", 1) / top) * (272 - 122);
  assert.ok(Math.abs(Number(base[2]) - y) < 0.06);
});
