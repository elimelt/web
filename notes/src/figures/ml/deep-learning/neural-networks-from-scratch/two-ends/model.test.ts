// The model against the NumPy class's losses and derivatives for each flower
// (figure-net.json, written by export_figure.py), and against central
// differences of a forward pass written here. Then the text's claims.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as m from "./model.ts";
import { num, readout, stage } from "./render.ts";

const ref = JSON.parse(readFileSync(new URL("../../../../../../content/ml/deep-learning/neural-networks-from-scratch-experiments/results/figure-net.json", import.meta.url), "utf8"));
const close = (a: unknown, b: unknown, tol: number, what: string) => {
  const [fa, fb] = [[a].flat(9) as number[], [b].flat(9) as number[]];
  assert.equal(fa.length, fb.length, what);
  fa.forEach((v, i) => assert.ok(Math.abs(v - fb[i]) <= tol * Math.max(1, Math.abs(fb[i])), `${what}[${i}]: ${v} is not ${fb[i]}`));
};

const hidden = (P: m.Params) => P.W1.map((row, j) => row.reduce((s, w, i) => s + w * P.x[i], P.b1[j]));
function lossRef(P: m.Params): number {
  const h = hidden(P).map((z) => Math.max(0, z));
  const z = P.W2.map((row, k) => row.reduce((s, w, j) => s + w * h[j], P.b2[k]));
  return Math.log(z.reduce((s, v) => s + Math.exp(v), 0)) - z[P.y];
}

test("the weights, flowers and every derivative are NumPy's", () => {
  const P = m.trained(0);
  for (const k of ["W1", "b1", "W2", "b2"] as const) close(P[k], ref[k], 0, k);
  ref.flowers.forEach((f: Record<string, any>, i: number) => {
    const s = m.compute(m.trained(i));
    close(s.L, f.loss, 1e-12, "loss");
    close(s.p, f.p, 1e-12, "p");
    close([s.gW1, s.d1, s.gW2, s.d2], [f.grads.W1, f.grads.b1, f.grads.W2, f.grads.b2], 1e-12, `derivatives ${i}`);
  });
});

test("every derivative is a central difference, over the whole range of the sliders", () => {
  let s = 3;
  const u = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  for (let c = 0; c < 200; c++) {
    let P = m.trained(0);
    m.RANGE_CM.forEach(([lo, hi], i) => (P = m.withInput(P, i, lo + u() * (hi - lo))));
    if (hidden(P).some((z) => Math.abs(z) < 1e-3)) continue;
    const pass = m.compute(P);
    for (const id of m.edgeIds()) {
      const v = m.getParam(P, id);
      const n = (lossRef(m.setParam(P, id, v + 1e-5)) - lossRef(m.setParam(P, id, v - 1e-5))) / 2e-5;
      assert.ok(Math.abs(n - m.analytic(pass, id)) < 1e-6 * Math.max(1, Math.abs(n)), `${id}: ${n}`);
    }
  }
});

test("the text: the largest derivative at the start, and the silent unit", () => {
  const { P, edge } = m.read(m.OPENING);
  const s = m.compute(P);
  const all = m.edgeIds().map((id) => Math.abs(m.analytic(s, id)));
  assert.equal(Math.max(...all), Math.abs(m.analytic(s, edge)));
  assert.deepEqual([P.x[2], s.d1[0], s.gW1[0][2]].map((v) => num(v, 3)), ["1.024", "−1.485", "−1.521"]);
  assert.ok(s.z1[3] < 0 && s.gW1[3].every((g) => g === 0) && s.gW2.every((row) => row[3] === 0));
  assert.equal(num(s.da1[3]), "0.12");
  assert.equal(num(s.p[2]), "0.61");
});

test("the text: petal width at its average, at its largest, and petal length at 3.8", () => {
  const mean = m.compute(m.read("3=1.2").P);
  assert.ok(mean.gW1.every((row) => Math.abs(row[3]) < 0.05));
  const sure = m.compute(m.read("3=2.5").P);
  assert.ok(sure.p[2] > 0.9999 && m.edgeIds().every((id) => Math.abs(m.analytic(sure, id)) < 0.001));
  const off = m.compute(m.read("2=3.8").P);
  assert.ok(off.p[2] < 0.011 && off.z1[0] < 0 && off.d1[0] === 0 && off.da1.slice(1).every((v) => Math.abs(v) < Math.abs(off.da1[0])));
});

test("each number stands on the side its lines end, and the readout says where a step goes", () => {
  const st = m.read(m.OPENING);
  const h1 = stage(st, true).split('<div class="te-node')[4];
  assert.ok(h1.indexOf("te-came") < h1.indexOf("<b>h₁") && h1.indexOf("<b>h₁") < h1.indexOf("te-blame"), h1);
  assert.match(readout(st), /−1\.521<\/b>.*larger\./);
  assert.match(readout(m.read("W1:3:2")), /where it is\./);
  const P = m.setParam(st.P, st.edge, m.getParam(st.P, st.edge) + 0.01);
  assert.ok(lossRef(P) < lossRef(st.P));
});

test("the drawing has a line for every weight, dashed where the derivative is zero", () => {
  const html = stage(m.read(m.OPENING), true);
  assert.equal(html.match(/class="te-e/g)!.length, 28);
  assert.equal(html.match(/te-none/g)!.length, 7);
});
