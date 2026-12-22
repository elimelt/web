// Checks the backpropagation figure against independent references: the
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

test("dragging an input moves it in 0.1 cm steps within the iris range and leaves the weights alone", () => {
  const P = m.trained(0);
  for (let i = 0; i < 4; i++) {
    const [lo, hi] = m.RANGE_CM[i];
    for (const f of m.FLOWERS) assert.ok(f.cm[i] >= lo && f.cm[i] <= hi, "every test flower is inside the range");
    const Q = m.withInput(P, i, 5.04);
    const want = Math.min(hi, Math.max(lo, 5.0));
    assert.ok(Math.abs(m.toCm(Q, i) - want) < 1e-12, `input ${i}`);
    assert.deepEqual(Q.W1, P.W1);
    Q.x.forEach((v, k) => k !== i && assert.equal(v, P.x[k]));
    assert.ok(Math.abs(m.toCm(m.withInput(P, i, -100), i) - lo) < 1e-12);
    assert.ok(Math.abs(m.toCm(m.withInput(P, i, 100), i) - hi) < 1e-12);
    // the slider's geometry inverts
    for (const cm of [lo, (lo + hi) / 2, hi]) assert.ok(Math.abs(r.cmAt(i, r.thumbX(i, cm)) - cm) < 1e-12);
  }
  assert.equal(m.edgeIds().length, 28);
  assert.equal(new Set(m.edgeIds()).size, 28);
});

test("each edge's derivative is the product of the value at its tail and the δ at its head, on random inputs", () => {
  const rand = mulberry(7);
  for (let c = 0; c < 200; c++) {
    let P = m.trained(c % 6);
    for (let i = 0; i < 4; i++) {
      const [lo, hi] = m.RANGE_CM[i];
      P = m.withInput(P, i, lo + rand() * (hi - lo));
    }
    const pass = m.compute(P);
    // independent forward pass for the cached values
    const h = P.W1.map((row, j) => row.reduce((s, w, i) => s + w * P.x[i], P.b1[j]));
    for (const id of m.edgeIds()) {
      const [kind, a, b] = id.split(":").map((v, i) => (i ? Number(v) : v));
      const tail = kind === "W1" ? P.x[b] : Math.max(0, h[b]);
      const head = kind === "W1" ? pass.d1[a] : pass.d2[a];
      assert.ok(Math.abs(m.analytic(pass, id) - tail * head) < 1e-12, id);
      // === treats −0 as 0, which is what the figure draws
      if (kind === "W1" && h[a] <= 0) assert.ok(m.analytic(pass, id) === 0);
      if (kind === "W2" && h[b] <= 0) assert.ok(m.analytic(pass, id) === 0);
      if (Math.abs(h[kind === "W1" ? a : b]) > 1e-4) {
        const n = fdRef(P, id);
        assert.ok(Math.abs(m.analytic(pass, id) - n) <= 1e-6 * Math.max(1, Math.abs(n)), `${id}: ${m.analytic(pass, id)} vs ${n}`);
      }
    }
  }
});

function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("the build draws every edge by the sign of its derivative, with no script needed", () => {
  const html = r.render({});
  assert.ok(html.startsWith('<figure class="bk" data-flower="0" data-param="W1:0:2"'), "starts on the steepest edge");
  const P = m.trained(0);
  const pass = m.compute(P);
  const lines = [...html.matchAll(/<line class="bk-e (bk-g\w+)" data-edge="([^"]+)"[^>]*stroke-width="([\d.]+)"/g)];
  assert.equal(lines.length, 28);
  const gmax = Math.max(...m.edgeIds().map((id) => Math.abs(m.analytic(pass, id))));
  for (const [, cls, id, w] of lines) {
    const g = m.analytic(pass, id);
    assert.equal(cls, g > 0 ? "bk-gpos" : g < 0 ? "bk-gneg" : "bk-gzero", id);
    if (g !== 0) assert.ok(Math.abs(Number(w) - (1.4 + (5.6 * Math.abs(g)) / gmax)) < 0.06, `${id} width`);
  }
  // h₄ is inactive on the first flower: its four weights in and three out are drawn as zero
  const zero = lines.filter(([, cls]) => cls === "bk-gzero").map(([, , id]) => id).sort();
  assert.deepEqual(zero, ["W1:3:0", "W1:3:1", "W1:3:2", "W1:3:3", "W2:0:3", "W2:1:3", "W2:2:3"]);
  assert.equal((html.match(/class="bk-hit"/g) ?? []).length, 28);
  assert.equal((html.match(/class="bk-node/g) ?? []).length, 11);
  assert.equal((html.match(/class="bk-in"/g) ?? []).length, 4);
  assert.equal((html.match(/class="bk-dl/g) ?? []).length, 7, "a δ under every hidden and output unit");
  // nothing is operable before the script: the select and button are disabled, no SVG element takes focus
  for (const tag of html.match(/<(button|select|input)\b[^>]*>/g)) assert.ok(tag.includes(" disabled"), tag);
  assert.ok(!html.includes("tabindex"));
  assert.equal((html.match(/aria-disabled="true"/g) ?? []).length, 4);
  // no stepper controls remain
  assert.ok(!/name="(step|back|reset|end)"/.test(html));
  assert.ok(!/[^\w]-\d/.test(html.replace(/<[^>]*>/g, "")), "minus signs are true minus signs");
  assert.equal(r.render({ flower: 99, param: "nope" }), html);
  assert.ok(r.render({ flower: 3, param: "W2:1:0" }).includes('data-flower="3" data-param="W2:1:0"'));
});

test("the selected edge rings its two factors, and the live diagram has one keyboard stop for the edges", () => {
  const P = m.trained(0);
  const pass = m.compute(P);
  for (const id of m.edgeIds()) {
    const svg = r.diagram(P, pass, id, true);
    const [kind, a, b] = id.split(":").map((v, i) => (i ? Number(v) : v));
    // exactly one unit ringed (the tail) and one δ marked (the head)
    const rings = [...svg.matchAll(/<g class="bk-node[^"]*bk-factor[^"]*"><circle class="bk-ring" cx="([\d.]+)" cy="([\d.]+)"/g)];
    assert.equal(rings.length, 1, id);
    assert.equal(Number(rings[0][1]), kind === "W1" ? r.COL.in : r.COL.hid);
    assert.equal(Number(rings[0][2]), r.rowY(b));
    const heads = [...svg.matchAll(/<g class="bk-dl bk-factor" transform="translate\(([\d.]+) ([\d.]+)\)"/g)];
    assert.equal(heads.length, 1, id);
    assert.equal(Number(heads[0][1]), kind === "W1" ? r.COL.hid : r.COL.out);
    assert.equal((svg.match(/tabindex="0"/g) ?? []).length, 1 + 4, "the selected edge and the four inputs");
    assert.ok(svg.includes(`data-param="${id}" role="button" tabindex="0" aria-pressed="true"`));
    // the readout multiplies the same two numbers
    const html = r.check(P, pass, id).split("bk-cghost")[0];
    const mm = html.match(/<span class="bk-k-head">([^<]*)<\/span> × <span class="bk-k-tail">([^<]*)<\/span> = ([^<]*)<\/p>/);
    assert.ok(mm, html);
    const head = kind === "W1" ? pass.d1[a] : pass.d2[a];
    const tail = kind === "W1" ? P.x[b] : pass.a1[b];
    assert.equal(mm[1], r.g3(head));
    assert.ok(Math.abs(unminus(mm[2]) - tail) <= 5e-4, `${id}: tail ${mm[2]} vs ${tail}`);
  }
});

function unminus(t) {
  return Number(t.replace("−", "-"));
}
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
    for (const id of m.edgeIds()) {
      const html = r.check(P, pass, id).split("bk-cghost")[0].replace(/<\/?span[^>]*>/g, "");
      const mm = html.match(new RegExp(`= ${NUM} × ${NUM} = ${NUM}</p>`));
      assert.ok(mm, html);
      const want = fromSci(mm[3]);
      const got = fromSci(mm[1]) * unminus(mm[2]);
      assert.ok(Math.abs(got - want) <= 0.03 * Math.abs(want) + 1e-3 * Math.abs(fromSci(mm[1])) + 1e-12, `flower ${f} ${id}: ${mm[0]}`);
      if (id.startsWith("W2:")) {
        const d = html.match(new RegExp(`ŷ − y = ${NUM} − ([01]) = ${NUM}</p>`));
        assert.ok(d, html);
        assert.ok(Math.abs(fromSci(d[1]) - Number(d[2]) - fromSci(d[3])) <= 0.051 * Math.abs(fromSci(d[3])) + 1e-12, `flower ${f}: ${d[0]}`);
      }
    }
  });
});

test("the numbers the note quotes for the first flower", () => {
  const P = m.trained(0);
  const pass = m.compute(P);
  const strip = (h) => h.split("bk-cghost")[0].replace(/<[^>]*>/g, "");
  assert.ok(r.summary(P, pass).includes("ŷ = 0.606"));
  assert.ok(r.summary(P, pass).includes("h₄ is inactive (z = −2.64)"));
  assert.ok(strip(r.check(P, pass, "W1:0:2")).includes("−1.485 × 1.024 = −1.521"));
  assert.equal(m.steepest(pass), "W1:0:2", "the largest weight derivative");
  const dead = strip(r.check(P, pass, "W1:3:2"));
  assert.ok(dead.includes("(W₂ᵀδ₂)₄ × ReLU′(z) = 0.120 × 0 = 0"), dead);
});

test("δ labels are short and drawn above every edge and unit, on plates wide enough for their glyphs", () => {
  assert.equal(r.dLabel(0.000257), "2.6×10⁻⁴");
  assert.equal(r.dLabel(-5.7e-5), "−5.7×10⁻⁵");
  assert.equal(r.dLabel(-1.4853), "−1.485");
  assert.equal(r.dLabel(0.0123), "0.012");
  assert.equal(r.pShown(0.999921), "0.9999210");
  assert.equal(r.g3(-7.864e-5), "−7.86 × 10⁻⁵");
  assert.equal(r.sci(9.996e-5, 2), "1.00 × 10⁻⁴");
  assert.equal(r.sci(2.7e-11), "2.7 × 10⁻¹¹");
  assert.equal(r.g3(-0.000338), "−0.000338");
  ref.flowers.forEach((_, f) => {
    const P = m.trained(f);
    const pass = m.compute(P);
    const svg = r.diagram(P, pass, "W1:0:2");
    assert.ok(svg.indexOf('class="bk-delta"') > svg.lastIndexOf('class="bk-node'), "δ labels are the top layer");
    const plates = [...svg.matchAll(/<g class="bk-dl[^"]*"[^>]*><rect class="bk-plate" x="([-\d.]+)em" y="([-\d.]+)em" width="([\d.]+)em" height="([\d.]+)em"[^>]*><\/rect><text class="bk-delta"[^>]*>([^<]*)<\/text><\/g>/g)];
    assert.equal(plates.length, 7);
    for (const [, x, y, w, h, text] of plates) {
      assert.ok(text.length <= 11, text);
      assert.equal(Number(x), -Number(w) / 2, "plate centred under the label");
      assert.equal(Number(w), r.plateEm(text));
      const floor = [...text].reduce((a, c) => a + (/[⁻⁰-⁹¹²³]/.test(c) ? 0.4 : /[ .]/.test(c) ? 0.28 : 0.55), 0);
      assert.ok(Number(w) >= floor + 0.4, `${text}: ${w}em`);
      assert.ok(Number(y) <= -0.78 && Number(y) + Number(h) >= 0.1, "plate spans cap height and baseline");
    }
    // the plate under a unit (14px on phones) clears the unit's ring above and the next row's below
    const outer = 25 + 5 + 3;
    assert.ok(r.DELTA_DY - 0.8 * 14 >= outer - 0.5);
    assert.ok(r.DELTA_DY + 0.12 * 14 <= 79 - outer);
  });
});

test("the input tracks end left of the input units", () => {
  assert.ok(r.TRACK.x1 + 8 < r.COL.in - 25, "thumb at the maximum clears the unit");
  const svg = r.diagram(m.trained(0), m.compute(m.trained(0)), "W1:0:2");
  for (const [, x] of svg.matchAll(/<circle class="bk-thumb" cx="([\d.]+)"/g)) assert.ok(Number(x) >= r.TRACK.x0 && Number(x) <= r.TRACK.x1);
});
