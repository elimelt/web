// Checks the autodiff stepper's forward- and reverse-mode accumulation against
// independent references: JAX's jacfwd, jacrev and grad on random networks
// (the fixture, written by
// notes/content/math/matrix-calculus-experiments/figure_reference.py), explicit
// products of the materialized local Jacobians, and central finite differences
// written here independently of the model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/autodiff-modes/model.ts");
const r = await load("components/autodiff-modes/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./autodiff-modes.fixture.json", import.meta.url)));

const MODES = ["forward", "reverse"];
const OUTPUTS = ["loss", "logits"];

function close(a, b, tol, what) {
  const fa = a.flat(Infinity);
  const fb = b.flat(Infinity);
  assert.equal(fa.length, fb.length, `${what}: length`);
  const scale = Math.max(1, ...fb.map(Math.abs));
  fa.forEach((v, i) => assert.ok(Math.abs(v - fb[i]) <= tol * scale, `${what}[${i}]: ${v} vs ${fb[i]}`));
}

// Independent forward evaluation and finite differences, not using the model.
function logits(net, x) {
  const a = net.W1.map((row, i) => row.reduce((s, w, j) => s + w * x[j], net.b1[i]));
  const h = a.map(Math.tanh);
  return net.W2.map((row, i) => row.reduce((s, w, j) => s + w * h[j], net.b2[i]));
}
function loss(net, x) {
  const z = logits(net, x);
  return Math.log(z.reduce((s, v) => s + Math.exp(v), 0)) - z[net.k];
}
function fd(net, output, h = 1e-6) {
  const f = (x) => (output === "loss" ? [loss(net, x)] : logits(net, x));
  const cols = net.x.map((_, j) => {
    const p = net.x.slice();
    const q = net.x.slice();
    p[j] += h;
    q[j] -= h;
    const fp = f(p);
    const fq = f(q);
    return fp.map((v, i) => (v - fq[i]) / (2 * h));
  });
  return cols[0].map((_, i) => cols.map((c) => c[i]));
}
const matmul = (A, B) => A.map((row) => B[0].map((_, j) => row.reduce((s, a, k) => s + a * B[k][j], 0)));
const diag = (v) => v.map((x, i) => v.map((_, j) => (i === j ? x : 0)));

test("Jacobians and parameter gradients match JAX on the fixture networks", () => {
  assert.ok(fixture.cases.length >= 5);
  for (const c of fixture.cases) {
    const net = c.net;
    const P = m.primal(net);
    close([P.L], [c.L], 1e-12, "L");
    close(P.z, c.z, 1e-12, "z");
    for (const mode of MODES) {
      for (const output of OUTPUTS) {
        const run = m.solve(net, mode, output);
        const want = output === "loss" ? [c.dL_dx] : c.dz_dx;
        close(run.jacobian, want, 1e-12, `${mode}/${output}`);
        if (mode === "reverse" && output === "loss") {
          for (const key of ["W1", "b1", "W2", "b2"]) close(run.params[key], c.grad[key], 1e-12, `grad ${key}`);
        } else {
          assert.equal(run.params, undefined);
        }
      }
    }
  }
});

test("forward mode takes one pass per input, reverse mode one per output", () => {
  const net = m.makeNet(5);
  const cases = { "forward/loss": [4, 5], "forward/logits": [4, 4], "reverse/loss": [1, 5], "reverse/logits": [3, 4] };
  for (const [key, [passes, per]] of Object.entries(cases)) {
    const [mode, output] = key.split("/");
    const run = m.solve(net, mode, output);
    assert.equal(run.passes, passes, key);
    assert.equal(run.steps.length, passes * per, key);
    const writers = run.steps.filter((s) => s.writes);
    assert.equal(writers.length, passes, key);
    writers.forEach((s, p) => {
      // a forward pass fills column p; a reverse pass fills row p
      const want = mode === "forward" ? run.jacobian.map((_, i) => [i, p]) : [0, 1, 2, 3].map((j) => [p, j]);
      assert.deepEqual(s.writes.cells, want, key);
    });
    // stepping a pass at a time reaches the end in `passes` moves
    let k = 0;
    let moves = 0;
    while (k < run.steps.length) {
      k = m.endOfPass(run, k);
      moves++;
      assert.equal(m.stateAt(run, k).done, moves);
    }
    assert.equal(moves, passes);
    const final = m.stateAt(run, run.steps.length);
    assert.ok(final.jac.flat().every((v) => !Number.isNaN(v)));
    assert.deepEqual(final.jac, run.jacobian);
    assert.equal(m.stateAt(run, 0).jac.flat().filter((v) => !Number.isNaN(v)).length, 0);
  }
});

test("every step equals the product with the materialized local Jacobians", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const net = m.makeNet(seed);
    const P = m.primal(net);
    const D = diag(P.h.map((h) => 1 - h * h));
    const y = [0, 1, 2].map((i) => (i === net.k ? 1 : 0));
    const g = [P.s.map((s, i) => s - y[i])]; // ∂L/∂z as a 1 × 3 row
    const col = (v) => v.map((x) => [x]);
    // forward: tangents are J_prefix · e_j
    const fw = m.solve(net, "forward", "loss");
    for (const s of fw.steps) {
      const e = col(m.basis(4, s.pass));
      const chain = { x: [], a: [net.W1], h: [D, net.W1], z: [net.W2, D, net.W1], L: [g, net.W2, D, net.W1] }[s.node];
      const want = chain.reduceRight((acc, J) => matmul(J, acc), e).map((row) => row[0]);
      close(s.vec, want, 1e-12, `forward ${s.node} seed ${seed}`);
    }
    // reverse: adjoints are u^T · J_suffix, here with the logits' seeds e_i
    const rv = m.solve(net, "reverse", "logits");
    for (const s of rv.steps) {
      const u = [m.basis(3, s.pass)];
      const chain = { z: [], h: [net.W2], a: [net.W2, D], x: [net.W2, D, net.W1] }[s.node];
      const want = chain.reduce((acc, J) => matmul(acc, J), u)[0];
      close(s.vec, want, 1e-12, `reverse ${s.node} seed ${seed}`);
    }
  }
});

test("the Jacobians agree with independent central differences, and the model's own check is accurate", () => {
  for (let seed = 1; seed <= 50; seed++) {
    const net = m.makeNet(seed);
    for (const output of OUTPUTS) {
      const ref = fd(net, output);
      for (const mode of MODES) close(m.solve(net, mode, output).jacobian, ref, 1e-8, `seed ${seed} ${mode}/${output}`);
      const mine = m.fdJacobian(net, output);
      assert.ok(m.maxRelErr(m.solve(net, "reverse", output).jacobian.flat(), mine.flat()) < 1e-8);
    }
    const pg = m.solve(net, "reverse", "loss").params;
    assert.ok(m.maxRelErr(m.flatParams(pg), m.flatParams(m.fdParams(net))) < 1e-8, `params seed ${seed}`);
    assert.equal(m.flatParams(pg).length, m.N_PARAMS);
  }
  // maxRelErr skips entries not yet computed
  assert.equal(m.maxRelErr([NaN, 1], [5, 1]), 0);
});

test("seeded networks are reproducible and printable", () => {
  assert.deepEqual(m.makeNet(3), m.makeNet(3));
  assert.notDeepEqual(m.makeNet(3), m.makeNet(4));
  for (let seed = 1; seed <= 30; seed++) {
    const net = m.makeNet(seed);
    for (const v of [...net.W1.flat(), ...net.b1, ...net.W2.flat(), ...net.b2, ...net.x]) assert.equal(Math.round(v * 100) / 100, v);
    assert.ok(net.k >= 0 && net.k < 3);
  }
});

test("render: disabled controls, no ids, every state's text is complete", () => {
  for (const mode of MODES) {
    for (const output of OUTPUTS) {
      const html = r.render({ mode, output });
      assert.equal(html, r.render({ mode, output }));
      assert.match(html, /<figure class="ad"/);
      assert.equal((html.match(/<button[^>]*disabled/g) ?? []).length, 6);
      assert.match(html, /<select name="output" disabled>/);
      assert.doesNotMatch(html, / id="/);
      assert.doesNotMatch(html, /NaN|undefined/);
      for (let seed = 1; seed <= 4; seed++) {
        const view = r.makeView(mode, output, seed);
        for (let k = 0; k <= view.run.steps.length; k++) {
          const st = m.stateAt(view.run, k);
          const text = r.headline(view.run, st) + r.progress(view.run, st) + r.chain(view.run, st) + r.jacobianPanel(view.run, st);
          assert.doesNotMatch(text, /NaN|undefined|Infinity/, `${mode}/${output} k=${k}`);
        }
        assert.match(r.progress(view.run, m.stateAt(view.run, view.run.steps.length)), /^Done/);
      }
    }
  }
  assert.equal(r.render({ mode: "bogus", output: 7 }), r.render({}));
  assert.equal(r.sci(3.14e-11), "3.1 × 10⁻¹¹");
});

test("dotted and barred letters are drawn as spans, never left to combining marks", () => {
  assert.equal(r.marks("L̇ = x"), '<span class="ad-acc ad-acc-dot ad-acc-tall">L<span class="ad-sr"> dot</span></span> = x');
  assert.equal(r.marks("ā"), '<span class="ad-acc ad-acc-bar">a<span class="ad-sr"> bar</span></span>');
  for (const mode of MODES) {
    for (const output of OUTPUTS) {
      const html = r.render({ mode, output });
      assert.doesNotMatch(html, /[̇̄ẋȧḣżā]/, `${mode}/${output}`);
      const view = r.makeView(mode, output, 1);
      for (let k = 0; k <= view.run.steps.length; k++) {
        const st = m.stateAt(view.run, k);
        const text = r.headlineHtml(view.run, st) + r.chain(view.run, st) + r.jacobianPanel(view.run, st);
        assert.doesNotMatch(text, /[̇̄ẋȧḣżā]/, `${mode}/${output} k=${k}`);
      }
      // The sizer holds every step's text, so the box fits the longest one.
      assert.equal((r.sizer(view.run).match(/<p>/g) ?? []).length, view.run.steps.length + 1);
    }
  }
});
