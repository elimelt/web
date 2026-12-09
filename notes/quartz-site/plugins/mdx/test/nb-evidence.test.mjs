// Checks the in-browser multinomial Naive Bayes against scikit-learn's
// MultinomialNB fitted on the same counts (figure_data.py writes its output to
// nb-figure-expected.json), and checks the scoring identities.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/nlp/reading/classification-experiments");
const data = JSON.parse(readFileSync(path.join(dir, "nb-figure.json"), "utf8"));
const expected = JSON.parse(readFileSync(path.join(dir, "nb-figure-expected.json"), "utf8"));

const model = await load("components/nb-evidence/model.ts");
const presets = await load("components/nb-evidence/presets.ts");
const view = await load("components/nb-evidence/view.ts");
const render = await load("components/nb-evidence/render.ts");
const m = model.buildModel(data);

test("the presets and the tokenizer match figure_data.py and scikit-learn's analyzer", () => {
  assert.deepEqual(presets.PRESETS, expected.presets);
  for (const t of expected.presets) assert.deepEqual(model.tokenize(t), expected.tokens[t], t);
  assert.deepEqual(model.tokenize("It's NOT bad... 10/10!"), ["it", "s", "not", "bad", "10", "10"]);
});

test("log posteriors and predictions match scikit-learn MultinomialNB at every recorded alpha", () => {
  for (const run of expected.runs) {
    for (const t of expected.presets) {
      const e = model.explain(m, t, run.alpha);
      const [ln, lp] = run.log_proba[t];
      assert.ok(Math.abs(e.logProba[0] - ln) < 1e-9, `${t} alpha=${run.alpha} neg ${e.logProba[0]} vs ${ln}`);
      assert.ok(Math.abs(e.logProba[1] - lp) < 1e-9, `${t} alpha=${run.alpha} pos ${e.logProba[1]} vs ${lp}`);
      assert.equal(e.total > 0 ? 1 : 0, run.predict[t], `${t} alpha=${run.alpha} prediction`);
    }
    for (const [w, want] of Object.entries(run.llr)) {
      assert.ok(Math.abs(model.llr(m, m.index.get(w), run.alpha) - want) < 1e-12, `${w} alpha=${run.alpha}`);
    }
  }
});

test("contributions sum to the score, out-of-vocabulary words are dropped, and the posterior is normalized", () => {
  const text = "zzqx the plot the plot thoroughly unwatchable mess zzqx";
  for (const k of presets.K_STEPS) {
    const e = model.explain(m, text, k);
    const sum = e.rows.reduce((a, r) => a + r.contrib, 0);
    assert.ok(Math.abs(e.priorLogRatio + sum - e.total) < 1e-12);
    assert.ok(Math.abs(Math.exp(e.logProba[0]) + Math.exp(e.logProba[1]) - 1) < 1e-12);
    for (const r of e.rows) assert.ok(Math.abs(r.contrib - r.n * r.llr) < 1e-12);
    assert.deepEqual(e.dropped.map((d) => d.word).filter((w) => w === "zzqx"), ["zzqx"]);
    assert.equal(e.dropped.find((d) => d.word === "zzqx").n, 2);
    assert.equal(e.rows.find((r) => r.word === "the").n, 2);
    // rows come sorted by the size of their contribution
    for (let i = 1; i < e.rows.length; i++) assert.ok(Math.abs(e.rows[i - 1].contrib) >= Math.abs(e.rows[i].contrib));
  }
  const empty = model.explain(m, "", 1);
  assert.equal(empty.total, empty.priorLogRatio);
  assert.equal(empty.priorLogRatio, 0); // 1,000 reviews per class
});

test("large k shrinks every log ratio toward 0, and the first-order term matches", () => {
  const big = 1e9;
  const V = m.words.length;
  for (let i = 0; i < V; i += 37) {
    const x = model.llr(m, i, big);
    assert.ok(Math.abs(x) < 1e-4);
    // log((p+k)/(n+k)) + log((Nn+kV)/(Np+kV)) = (p-n)/k - (Np-Nn)/(kV) + O(1/k^2)
    const first = (m.pos[i] - m.neg[i]) / big - (m.totPos - m.totNeg) / (big * V);
    assert.ok(Math.abs(x - first) < 1e-9, `${m.words[i]}: ${x} vs ${first}`);
  }
  // add-k with tiny k approaches the unsmoothed estimate wherever both counts are positive
  const i = m.index.get("bad");
  const mle = Math.log(m.pos[i] / m.totPos) - Math.log(m.neg[i] / m.totNeg);
  assert.ok(Math.abs(model.llr(m, i, 1e-9) - mle) < 1e-6);
});

test("the build-time figure has a fixed number of rows for every preset and for long text", () => {
  const count = (html) => (html.match(/class="nbay-row[ "]/g) ?? []).length;
  for (let p = 0; p < presets.PRESETS.length; p++) {
    const html = render.render({ preset: p, alpha: 1 });
    assert.equal(count(html), view.ROWS + 1, `preset ${p}`); // rows plus the sum row
    assert.ok(html.includes("disabled"));
  }
  const long = model.explain(m, "a b c d e f g h i j k l m n o p q r s t u v w x y z the film was good bad".repeat(3), 0.1);
  const html = view.rows(long);
  assert.equal(count(html), view.ROWS);
  assert.match(view.more(long, m.words.length), /more words not shown/);
  assert.throws(() => render.render({ alpha: 2 }));
  // long out-of-vocabulary words are shortened so the note keeps its reserved height
  const odd = view.more(model.explain(m, "x".repeat(60) + " " + "y".repeat(60), 1), m.words.length);
  assert.ok(odd.includes("x".repeat(13) + "…") && !odd.includes("x".repeat(14)));
  assert.equal(view.count(9999), "9,999");
  assert.equal(view.count(41498), "41.5k");
  assert.equal(view.signed(-0.001), "0.00");
  assert.equal(view.signed(-1.5), "−1.50");
});
