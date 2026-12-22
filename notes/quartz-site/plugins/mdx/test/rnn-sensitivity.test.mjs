// Checks the RNN sensitivity figure against NumPy: rnn_lab.py's own forward
// pass and BPTT on the same float16 weights (export_figure.py wrote the
// fixture), the reach values recorded in runs/*-s0.json over 64 validation
// windows, and central finite differences of the figure's own forward pass.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { load } from "./load.mjs";

const m = await load("components/rnn-sensitivity/model.ts");
const dir = new URL("../../../../content/ml/deep-learning/recurrent-neural-networks-experiments/", import.meta.url);
const models = m.decode(new Uint8Array(gunzipSync(readFileSync(new URL("figure/weights.bin.gz", dir)))));
const fixture = JSON.parse(readFileSync(new URL("./rnn-sensitivity.fixture.json", import.meta.url), "utf8"));
const initial = JSON.parse(readFileSync(new URL("figure/initial.json", dir), "utf8"));

const ids = (text) => [...text].map((c) => models.chars.indexOf(c));
const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300), `${msg}: ${a} vs ${b}`);

test("the weights file holds both trained models", () => {
  assert.equal(models.chars.length, 65);
  assert.equal(models.vanilla.H, 256);
  assert.equal(models.lstm.H, 128);
  const count = (n) => n.Wx.length + n.U.length + n.b.length + n.Wy.length + n.by.length;
  assert.equal(count(models.vanilla), 99137);
  assert.equal(count(models.lstm), 107713);
});

test("sensitivities and logits match rnn_lab.py's NumPy BPTT on the same weights", () => {
  for (const cs of fixture.cases) {
    for (const arch of ["vanilla", "lstm"]) {
      const want = cs.models[arch];
      const text = ids(cs.text);
      const got = m.sensitivity(models[arch], text, cs.end, cs.end + 1 < text.length && want.target === text[cs.end + 1] ? want.target : undefined);
      assert.equal(got.target, want.target, `${arch} ${cs.text} target`);
      assert.equal(got.ratio.length, want.sens.length);
      for (let t = 0; t < got.ratio.length; t++) close(got.ratio[t], want.sens[t], 1e-8, `${arch} "${cs.text}" end ${cs.end} t ${t}`);
      for (let v = 0; v < want.logits.length; v++) close(got.logits[v], want.logits[v], 1e-9, `${arch} logit ${v}`);
    }
  }
});

test("median reach over the 64 validation windows matches the recorded runs", () => {
  // rnn_lab.reach(): 100 characters of warm-up, a 100-character window, loss
  // at the window's last character on the character after it.
  for (const arch of ["vanilla", "lstm"]) {
    const ratios = fixture.windows.map((w) => {
      const t = ids(w);
      const r = m.sensitivity(models[arch], t, 199, t[200]).ratio;
      return Array.from({ length: 100 }, (_, k) => r[199 - k]);
    });
    for (const k of [1, 5, 10, 25, 50]) {
      const col = ratios.map((r) => r[k]).sort((a, b) => a - b);
      const med = (col[31] + col[32]) / 2;
      // Same float16 weights in NumPy: equal to rounding.
      close(med, fixture.reach16[arch][k], 1e-6, `${arch} k=${k} vs NumPy on float16 weights`);
      // The float32 run recorded in runs/<arch>-s0.json: float16 export moves it by a few percent.
      close(med, fixture.reach_recorded[arch][k], 0.08, `${arch} k=${k} vs recorded reach_final`);
    }
  }
});

test("state gradients agree with central finite differences of the forward pass", () => {
  const text = ids("ROMEO: But soft, what light");
  const end = text.length - 1;
  const target = models.chars.indexOf("h");
  for (const arch of ["vanilla", "lstm"]) {
    const net = models[arch];
    const s = m.sensitivity(net, text, end, target);
    // The gradient norm at the endpoint, rebuilt from finite differences, is
    // the anchor; check the relative norm at a few earlier positions.
    const fdNorm = (from) => {
      const H = net.H;
      const eps = 1e-5;
      let n2 = 0;
      const zero = new Float64Array(H);
      for (const which of arch === "lstm" ? ["h", "c"] : ["h"]) {
        for (let k = 0; k < H; k++) {
          const d = new Float64Array(H);
          d[k] = eps;
          const up = which === "h" ? m.lossFrom(net, text, end, target, from, d, null) : m.lossFrom(net, text, end, target, from, zero, d);
          d[k] = -eps;
          const dn = which === "h" ? m.lossFrom(net, text, end, target, from, d, null) : m.lossFrom(net, text, end, target, from, zero, d);
          const g = (up - dn) / (2 * eps);
          n2 += g * g;
        }
      }
      return Math.sqrt(n2);
    };
    const top = fdNorm(end);
    for (const from of [end - 1, end - 4, end - 12]) close(fdNorm(from) / top, s.ratio[from], 2e-4, `${arch} from ${from}`);
  }
});

test("the build-time figure's values are the model's", () => {
  const text = ids(initial.text);
  for (const arch of ["vanilla", "lstm"]) {
    const s = m.sensitivity(models[arch], text, initial.end);
    assert.equal(s.target, initial.models[arch].target);
    for (let t = 0; t < s.ratio.length; t++) close(s.ratio[t], initial.models[arch].sens[t], 1e-8, `${arch} t ${t}`);
    close(s.probs[s.target], initial.models[arch].top[0][1], 1e-9, `${arch} top probability`);
  }
});

test("the values the note quotes", () => {
  // A run of one letter: the vanilla RNN's sensitivity falls below 1e-4 at 25
  // characters back, to about 3e-6 at 35; the LSTM's stays above 3.6e-2.
  const a = ids("a".repeat(40));
  const v = m.sensitivity(models.vanilla, a, 39).ratio;
  const l = m.sensitivity(models.lstm, a, 39).ratio;
  assert.equal(m.reachBelow(v, 39, 1e-4), 25);
  assert.ok(v[39 - 35] > 2e-6 && v[39 - 35] < 3e-6, `vanilla ${v[4]}`);
  assert.ok(Math.min(...l) > 3.6e-2, `lstm ${Math.min(...l)}`);
  // The opening line: both below 1e-2 within 23 characters, then between 1e-3 and 1e-2.
  const t = ids(initial.text);
  const e = t.length - 1;
  for (const arch of ["vanilla", "lstm"]) {
    const r = m.sensitivity(models[arch], t, e).ratio;
    assert.ok(m.reachBelow(r, e, 1e-2) <= 23, arch);
    assert.ok(Math.min(...r) > 1e-3, arch);
  }
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render } = await load("components/rnn-sensitivity/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="rnn-sensitivity" data-src="[^"]+weights\.bin\.gz"/);
  assert.ok(/<input [^>]*name="text"[^>]*disabled/.test(html));
  assert.equal((html.match(/class="rnn-sensitivity-cell[ "]/g) ?? []).length, initial.text.length);
  const cells = (html.match(/<button [^>]*>/g) ?? []).filter((b) => b.includes("rnn-sensitivity-cell"));
  assert.equal(cells.length, initial.text.length);
  assert.ok(cells.every((b) => / disabled>$/.test(b)));
  assert.ok(html.includes("rnn-sensitivity-chart"));
});
