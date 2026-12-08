// Checks the backpropagation stepper against independent references: the
// note's NumPy MLP class (loss, softmax and every gradient for each flower,
// written by notes/content/ml/deep-learning/neural-networks-from-scratch-
// experiments/export_figure.py), and central finite differences of a forward
// pass written here without the model, on the trained weights and on random
// ones.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/backprop-stepper/model.ts");
const r = await load("components/backprop-stepper/render.ts");
const ref = JSON.parse(
  readFileSync(
    new URL("../../../../content/ml/deep-learning/neural-networks-from-scratch-experiments/results/figure-net.json", import.meta.url),
  ),
);

function close(a, b, tol, what) {
  const fa = [a].flat(Infinity);
  const fb = [b].flat(Infinity);
  assert.equal(fa.length, fb.length, `${what}: length`);
  fa.forEach((v, i) => assert.ok(Math.abs(v - fb[i]) <= tol * Math.max(1, Math.abs(fb[i])), `${what}[${i}]: ${v} vs ${fb[i]}`));
}

// A forward pass and loss written independently of the model.
function lossRef(P) {
  const h = P.W1.map((row, j) => Math.max(0, row.reduce((s, w, i) => s + w * P.x[i], P.b1[j])));
  const z = P.W2.map((row, k) => row.reduce((s, w, j) => s + w * h[j], P.b2[k]));
  return Math.log(z.reduce((s, v) => s + Math.exp(v), 0)) - z[P.y];
}
function fdRef(P, id, eps = 1e-6) {
  const [kind, a, b] = id.split(":").map((v, i) => (i ? Number(v) : v));
  const bump = (d) => {
    const Q = JSON.parse(JSON.stringify(P));
    if (b === undefined) Q[kind][a] += d;
    else Q[kind][a][b] += d;
    return lossRef(Q);
  };
  return (bump(eps) - bump(-eps)) / (2 * eps);
}

test("the figure's data is the exported network", () => {
  close(m.MU, ref.mu, 0, "mu");
  close(m.SD, ref.sd, 0, "sd");
  const P = m.trained(0);
  close(P.W1, ref.W1, 0, "W1");
  close(P.b1, ref.b1, 0, "b1");
  close(P.W2, ref.W2, 0, "W2");
  close(P.b2, ref.b2, 0, "b2");
  assert.equal(m.FLOWERS.length, ref.flowers.length);
  ref.flowers.forEach((f, i) => {
    assert.equal(m.FLOWERS[i].row, f.row);
    assert.equal(m.FLOWERS[i].species, f.species);
    close(m.FLOWERS[i].cm, f.cm, 0, "cm");
    close(m.trained(i).x, f.x, 1e-15, "x");
  });
});

test("forward and backward pass match the note's NumPy MLP for every flower", () => {
  ref.flowers.forEach((f, i) => {
    const P = m.trained(i);
    const pass = m.compute(P);
    close(pass.L, f.loss, 1e-12, `L ${i}`);
    close(m.loss(P), f.loss, 1e-12, `loss() ${i}`);
    close(pass.p, f.p, 1e-12, `p ${i}`);
    close(pass.gW1, f.grads.W1, 1e-12, `W1 ${i}`);
    close(pass.d1, f.grads.b1, 1e-12, `b1 ${i}`);
    close(pass.gW2, f.grads.W2, 1e-12, `W2 ${i}`);
    close(pass.d2, f.grads.b2, 1e-12, `b2 ${i}`);
    close(pass.gx, f.gx, 1e-12, `gx ${i}`);
  });
});

test("an inactive ReLU unit passes no gradient to its incoming weights", () => {
  const pass = m.compute(m.trained(0));
  const off = pass.z1.map((z, j) => (z <= 0 ? j : -1)).filter((j) => j >= 0);
  assert.ok(off.length > 0, "the default flower has an inactive unit");
  for (const j of off) {
    // === treats −0 as 0, which is what the figure draws
    assert.ok(pass.a1[j] === 0 && pass.d1[j] === 0);
    assert.notEqual(pass.da1[j], 0, "the upstream gradient itself is not zero");
    pass.gW1[j].forEach((g) => assert.ok(g === 0));
    pass.gW2.forEach((row) => assert.ok(row[j] === 0));
  }
});

test("every derivative agrees with central differences, on trained and random weights", () => {
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const cases = ref.flowers.map((_, i) => m.trained(i));
  for (let c = 0; c < 20; c++) {
    let P = m.trained(c % ref.flowers.length);
    for (const id of m.paramIds()) P = m.setParam(P, id, (rand() - 0.5) * 6);
    cases.push(P);
  }
  let worst = 0;
  for (const P of cases) {
    const pass = m.compute(P);
    for (const id of m.paramIds()) {
      const a = m.analytic(pass, id);
      const n = fdRef(P, id);
      // a ReLU kink inside ±eps makes the difference quotient meaningless
      const kink = P.W1.some((row, j) => Math.abs(row.reduce((s, w, i) => s + w * P.x[i], P.b1[j])) < 1e-4);
      if (kink) continue;
      // rounding in the difference quotient is about 1e-16 · |L| / eps, up to a few 1e-9 on random weights
      const err = Math.abs(a - n) - 1e-8;
      worst = Math.max(worst, err / Math.max(Math.abs(a), Math.abs(n), 1e-3));
      assert.ok(err <= 1e-6 * Math.max(Math.abs(a), Math.abs(n)), `${id}: ${a} vs ${n}`);
      assert.ok(Math.abs(m.central(P, id) - n) < 1e-6, `central ${id}`);
    }
  }
  assert.ok(worst < 1e-5);
});

test("setParam changes one value and leaves the original untouched", () => {
  const P = m.trained(2);
  for (const id of m.paramIds()) {
    const Q = m.setParam(P, id, 1.25);
    assert.equal(m.getParam(Q, id), 1.25);
    assert.notEqual(m.getParam(P, id), 1.25);
    const changed = m.paramIds().filter((other) => m.getParam(Q, other) !== m.getParam(P, other));
    assert.deepEqual(changed, [id]);
  }
  assert.equal(m.paramIds().length, 4 + 16 + 4 + 12 + 3);
  for (const bad of ["W1:4:0", "W2:0:4", "x:4", "b2:3", "W1:0", "b1:0:1", "y:0", "W1:-1:0"]) assert.equal(m.isParam(bad), false, bad);
});

test("the stepper reveals the forward pass, then the backward pass, one unit at a time", () => {
  const s0 = m.shownAt(0);
  assert.equal(s0.step.kind, "start");
  assert.ok(!s0.hid.some(Boolean) && !s0.out.some(Boolean) && !s0.loss && !s0.dout.some(Boolean) && !s0.dhid.some(Boolean) && !s0.dx);
  const end = m.shownAt(m.LAST);
  assert.ok(end.hid.every(Boolean) && end.out.every(Boolean) && end.loss && end.dout.every(Boolean) && end.dhid.every(Boolean) && end.dx);
  let prevCount = -1;
  for (let k = 0; k <= m.LAST; k++) {
    const s = m.shownAt(k);
    const count = [...s.hid, ...s.out, s.loss, ...s.dout, ...s.dhid, s.dx].filter(Boolean).length;
    assert.equal(count, prevCount + 1, `step ${k} reveals one thing`);
    prevCount = count;
    // backward values only after the loss, and a hidden δ only after every output δ
    if (s.dout.some(Boolean)) assert.ok(s.loss);
    if (s.dhid.some(Boolean)) assert.ok(s.dout.every(Boolean));
    if (s.loss) assert.ok(s.out.every(Boolean) && s.hid.every(Boolean));
  }
  for (const id of m.paramIds()) {
    const k = m.stepFor(id);
    assert.ok(k > 8 && k <= m.LAST, id);
    assert.equal(m.gradKnown(m.shownAt(k - 1), id), false);
    assert.equal(m.gradKnown(m.shownAt(k), id), true);
  }
  assert.deepEqual(m.shownAt(-3), m.shownAt(0));
  assert.deepEqual(m.shownAt(99), m.shownAt(m.LAST));
});

test("the build renders step 0 with disabled controls and every edge selectable", () => {
  const html = r.render({});
  assert.ok(html.startsWith('<figure class="bk"'));
  assert.equal((html.match(/class="bk-hit"/g) ?? []).length, 28);
  assert.equal((html.match(/class="bk-node/g) ?? []).length, 11);
  assert.equal((html.match(/<option /g) ?? []).length, ref.flowers.length + 39);
  for (const tag of html.match(/<(button|select|input)\b[^>]*>/g)) assert.ok(tag.includes(" disabled"), tag);
  assert.ok(html.includes("Step 0 of 16"));
  assert.ok(!html.includes("bk-gpos") || html.indexOf("bk-gpos") > html.indexOf("bk-legend"), "no gradient colours on the graph at step 0");
  assert.ok(!/[^\w]-\d/.test(html.replace(/<[^>]*>/g, "")), "minus signs are true minus signs");
  // props fall back to defaults
  assert.equal(r.render({ flower: 99, param: "nope" }), html);
  assert.ok(r.render({ flower: 3, param: "x:1" }).includes('data-flower="3" data-param="x:1"'));
});

test("the step text and check panel agree with the computed values", () => {
  const P = m.trained(0);
  const pass = m.compute(P);
  const loss = r.headline(P, pass, m.shownAt(8));
  assert.ok(loss.includes(`= ${pass.L.toFixed(3)}`), loss);
  const off = pass.z1.findIndex((z) => z <= 0);
  const dh = r.headline(P, pass, m.shownAt(m.stepFor(`b1:${off}`)));
  assert.ok(dh.includes("inactive") && dh.includes("δ(h"), dh);
  const id = "W1:0:2";
  const before = r.check(P, pass, m.shownAt(0), id);
  const after = r.check(P, pass, m.shownAt(m.LAST), id);
  assert.ok(before.split("bk-cghost")[0].includes("reaches"));
  assert.ok(after.split("bk-cghost")[0].includes("relative error"));
  // both variants are always present, so the panel's height does not change
  for (const html of [before, after]) assert.ok(html.includes("reaches") && html.includes("relative error"));
  assert.equal(r.sci(2.7e-11), "2.7 × 10⁻¹¹");
  assert.equal(r.g3(-0.000338), "−0.000338");
});

const unminus = (t) => Number(t.replace("−", "-"));
const fromSci = (t) => {
  const m = t.match(/^(−?[\d.]+) × 10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/);
  if (!m) return unminus(t);
  const e = [...m[2]].map((c) => ("⁻⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c) === 0 ? "-" : String("⁻⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c) - 1))).join("");
  return unminus(m[1]) * 10 ** Number(e);
};
const NUM = "(−?[\\d.]+(?: × 10[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)?)";

test("readouts show enough digits that the shown operands give the shown result", () => {
  ref.flowers.forEach((_, f) => {
    const P = m.trained(f);
    const pass = m.compute(P);
    for (let k = 0; k < 3; k++) {
      const text = r.headline(P, pass, m.shownAt(m.stepFor(`b2:${k}`)));
      const mm = text.match(new RegExp(`ŷ − y = ${NUM} − ([01]) = ${NUM}\\.`));
      assert.ok(mm, text);
      const d = fromSci(mm[3]);
      const diff = fromSci(mm[1]) - Number(mm[2]);
      assert.ok(Math.abs(diff - d) <= 0.051 * Math.abs(d) + 1e-12, `flower ${f}: ${mm[0]}`);
    }
    for (const id of m.paramIds().filter((id) => /^W[12]:/.test(id))) {
      const html = r.check(P, pass, m.shownAt(m.LAST), id).split("bk-cghost")[0];
      const mm = html.match(new RegExp(`= ${NUM} × ${NUM} = ${NUM}</p>`));
      assert.ok(mm, html);
      const want = fromSci(mm[3]);
      const got = fromSci(mm[1]) * unminus(mm[2]);
      // operands are rounded to 2–3 significant figures and 3 decimals
      assert.ok(Math.abs(got - want) <= 0.03 * Math.abs(want) + 1e-3 * Math.abs(fromSci(mm[1])) + 1e-12, `flower ${f} ${id}: ${mm[0]}`);
    }
  });
  // the first virginica, as in the prose: δ(h₁) −1.485 × petal length 1.024 = −1.521
  const P = m.trained(0);
  assert.ok(r.check(P, m.compute(P), m.shownAt(m.LAST), "W1:0:2").includes("−1.485 × 1.024 = −1.521"));
});

test("δ labels under the units are short and drawn above every edge and unit", () => {
  assert.equal(r.dLabel(0.000257), "2.6×10⁻⁴");
  assert.equal(r.dLabel(-5.7e-5), "−5.7×10⁻⁵");
  assert.equal(r.dLabel(-1.4853), "−1.485");
  assert.equal(r.dLabel(0.0123), "0.012");
  assert.equal(r.pShown(0.999921), "0.9999210");
  assert.equal(r.g3(-7.864e-5), "−7.86 × 10⁻⁵");
  assert.equal(r.sci(9.996e-5, 2), "1.00 × 10⁻⁴");
  assert.equal(r.pShown(0.606), "0.606");
  ref.flowers.forEach((_, f) => {
    const P = m.trained(f);
    const pass = m.compute(P);
    const svg = r.diagram(P, pass, m.shownAt(m.LAST), "W1:0:2");
    const labels = svg.match(/class="bk-delta"[^>]*>δ ([^<]*)</g).map((t) => t.split("δ ")[1].slice(0, -1));
    assert.equal(labels.length, 11);
    for (const l of labels) assert.ok(l.length <= 9, l);
    assert.ok(svg.indexOf('class="bk-delta"') > svg.lastIndexOf('class="bk-node'), "δ labels are the top layer");
    // each label sits on an opaque plate drawn just before it, wide enough for its glyphs
    const plates = [...svg.matchAll(/<g class="bk-dl"[^>]*><rect class="bk-plate" x="([-\d.]+)em" y="([-\d.]+)em" width="([\d.]+)em" height="([\d.]+)em"[^>]*><\/rect><text class="bk-delta"[^>]*>([^<]*)<\/text><\/g>/g)];
    assert.equal(plates.length, 11);
    for (const [, x, y, w, h, text] of plates) {
      assert.equal(Number(x), -Number(w) / 2, "plate centred under the label");
      assert.equal(Number(w), r.plateEm(text));
      // at least 0.55 em per glyph (0.4 em per superscript, 0.28 em per space or point) plus padding
      const floor = [...text].reduce((a, c) => a + (/[⁻⁰-⁹¹²³]/.test(c) ? 0.4 : /[ .]/.test(c) ? 0.28 : 0.55), 0);
      assert.ok(Number(w) >= floor + 0.4, `${text}: ${w}em`);
      assert.ok(Number(y) <= -0.78 && Number(y) + Number(h) >= 0.1, "plate spans cap height and baseline");
    }
  });
});

test("side labels and δ plates stay clear of a selected unit's ring", () => {
  const P = m.trained(0);
  const pass = m.compute(P);
  for (const sel of ["x:3", "b2:1", "b1:2"]) {
    const svg = r.diagram(P, pass, m.shownAt(m.LAST), sel);
    const ring = svg.match(/<circle class="bk-ring" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/);
    const [cx, cy, rr] = ring.slice(1).map(Number);
    const outer = rr + 3; // half the 6px ring stroke
    if (sel.startsWith("x:")) {
      const lab = svg.match(/class="bk-lab bk-lab-in" x="([\d.]+)" y="([\d.]+)"/g).map((t) => Number(t.match(/x="([\d.]+)"/)[1]));
      for (const x of lab) assert.ok(cx - outer - x >= 4, `input label at ${x}, ring edge at ${cx - outer}`);
    }
    if (sel.startsWith("b2:")) {
      const x = Number(svg.match(/class="bk-lab bk-lab-out[^"]*" x="([\d.]+)"/)[1]);
      assert.ok(x - (cx + outer) >= 4, `species label at ${x}, ring edge at ${cx + outer}`);
    }
    // the plate under this unit (14px on phones, 0.8 em above the baseline) starts below the ring
    const dy = r.DELTA_DY;
    assert.ok(cy + dy - 0.8 * 14 >= cy + outer - 0.5, "own ring clear of the plate");
    // and ends above the ring of the unit in the next row (79 apart)
    assert.ok(cy + dy + 0.12 * 14 <= cy + 79 - outer, "next row's ring clear of the plate");
  }
});

test("the check panel and step text reserve the height of their longest variants", () => {
  const P = m.trained(0);
  const pass = m.compute(P);
  const longest = r.check(P, pass, m.shownAt(0), "x:0").split("bk-cghost").at(-1);
  ref.flowers.forEach((_, f) => {
    const Q = m.trained(f);
    const qp = m.compute(Q);
    for (const id of m.paramIds()) {
      const shown = r.check(Q, qp, m.shownAt(m.LAST), id).split('<div class="bk-cghost"')[0];
      const lines = shown.match(/<p>.*?<\/p>/g);
      const ghost = longest.match(/<p>.*?<\/p>/g);
      lines.forEach((l, i) => assert.ok(l.replace(/<[^>]*>/g, "").length <= ghost[i].replace(/<[^>]*>/g, "").length, `${f} ${id}: ${l}`));
    }
  });
  // the sizer holds, for every step, text at least as long as any flower's
  const sz = r.sizer(P, pass).match(/<p>.*?<\/p>/g);
  ref.flowers.forEach((_, f) => {
    const Q = m.trained(f);
    const qp = m.compute(Q);
    for (let k = 0; k <= m.LAST; k++) assert.ok(sz[k].length - 7 >= r.headline(Q, qp, m.shownAt(k)).replace(/&/g, "&amp;").length - 0, `step ${k}`);
  });
});
