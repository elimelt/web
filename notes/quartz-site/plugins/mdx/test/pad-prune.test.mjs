// Checks the padding-pruning figure against an independent reference and the
// raw benchmark output: the pruning rule and the encoder cost lookup must match
// pruning_reference.py (exact fractions, numpy.interp) case by case, the cost
// summary must match medians recomputed from the raw runs, and the charts must
// keep their labels inside the viewBox at desktop and phone font sizes.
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

test("charts keep labels inside the viewBox at desktop and phone sizes", () => {
  for (const model of m.MODELS) {
    for (const [strategy, clip, param] of [["none", 30, 0], ["fixed", 1, 0], ["fixed", 5, 250], ["percent", 29.5, 50]]) {
      const s = r.initial({ model, strategy, clip, param });
      const p = r.planOf(s);
      for (const size of [{ tick: 12, axis: 12.5 }, { tick: 20, axis: 20 }]) {
        const chart = r.chart(s, p);
        const boxes = texts(chart, { "padprn-tick": size.tick, "padprn-axis": size.axis });
        assert.deepEqual(overflow(boxes, viewBox(chart)), [], `${model} chart overflow`);
        assert.deepEqual(overlaps(boxes, 2), [], `${model} chart labels collide`);
        const strip = r.strip(p);
        const sb = texts(strip, { "padprn-stick": size.tick });
        assert.deepEqual(overflow(sb, viewBox(strip)), [], "strip overflow");
        assert.deepEqual(overlaps(sb, 2), [], "strip labels collide");
      }
    }
  }
});

test("render and readout agree with the model", () => {
  const html = r.render({ model: "base", strategy: "fixed", clip: 5, param: 50 });
  assert.match(html, /250 content positions, 100 padding kept, <b>1150 cut<\/b>/);
  const sp = m.speedup("base", 350);
  assert.ok(html.includes(`${sp.toFixed(1)}× faster`));
  assert.equal((html.match(/disabled/g) || []).length, 8);
  const none = r.render({ strategy: "none", clip: 12 });
  assert.match(none, /600 content positions; Whisper processes all 1500/);
  const small = r.render({ strategy: "fixed", clip: 29, param: 50 });
  assert.match(small, /nothing is pruned/);
  // Accessible text pluralises.
  assert.match(r.stripLabel(m.plan(0.02, "fixed", 1)), /1 content position,/);
});

test("states with nothing cut draw no pruned point and hide its keys", () => {
  for (const props of [{ strategy: "none", clip: 5 }, { strategy: "fixed", clip: 30, param: 50 }, { strategy: "fixed", clip: 29, param: 50 }]) {
    const s = r.initial(props);
    const p = r.planOf(s);
    assert.equal(p.kept, 1500);
    const html = r.render(props);
    assert.match(html, /data-cut="false"/);
    assert.doesNotMatch(r.chart(s, p), /padprn-now|padprn-cursor/);
    assert.match(r.chartLabel(s, p), /all 1500 positions take [\d.]+ ms\.$/);
  }
  const s = r.initial({ strategy: "fixed", clip: 5, param: 50 });
  assert.match(r.chart(s, r.planOf(s)), /<polygon class="padprn-now"/);
  assert.match(r.render({ strategy: "fixed", clip: 5, param: 50 }), /data-cut="true"/);
  // A 30 s clip has no padding at all.
  assert.match(r.render({ strategy: "fixed", clip: 30, param: 50 }), /1500 content positions; no padding to cut\./);
  // The line starts at the first measured length, not at the origin.
  const first = r.chart(s, r.planOf(s)).match(/<polyline class="padprn-line" points="([\d.]+),/)[1];
  assert.equal(Number(first), Number(r.chartScales("base").x(50).toFixed(1)));
});
