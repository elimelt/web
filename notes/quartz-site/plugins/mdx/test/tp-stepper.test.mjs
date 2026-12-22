// Checks the tensor-parallel MLP stepper against an independent unsplit
// implementation written here (its own matmul and GeLU, and gradients by
// central finite differences), its byte counts against the ring closed forms,
// and its collective order against the Python run with torch.distributed in
// content/ml/training-systems/distributed/tensor-and-sequence-parallelism/.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const raw = path.join(here, "../../../../content/ml/training-systems/distributed/tensor-and-sequence-parallelism/raw");
const model = await load("components/tp-stepper/model.ts");
const view = await load("components/tp-stepper/render.ts");

// --- independent reference
const mm = (a, b) => {
  const out = [];
  for (let i = 0; i < a.length; i++) {
    out.push([]);
    for (let j = 0; j < b[0].length; j++) {
      let acc = 0;
      for (let k = 0; k < b.length; k++) acc += a[i][k] * b[k][j];
      out[i].push(acc);
    }
  }
  return out;
};
const g = (x) => 0.5 * x * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (x + 0.044715 * x * x * x)));
const forward = ({ X, A, B }) => mm(mm(X, A).map((r) => r.map(g)), B);
const loss = (inp) => forward(inp).reduce((acc, row, i) => acc + row.reduce((a, v, j) => a + v * inp.G[i][j], 0), 0);
const clone = (inp) => JSON.parse(JSON.stringify(inp));
function fdGrad(inp, name) {
  const eps = 1e-6;
  return inp[name].map((row, i) =>
    row.map((_, j) => {
      const p = clone(inp);
      const m = clone(inp);
      p[name][i][j] += eps;
      m[name][i][j] -= eps;
      return (loss(p) - loss(m)) / (2 * eps);
    }),
  );
}
const maxDiff = (a, b) => Math.max(...a.flatMap((r, i) => r.map((v, j) => Math.abs(v - b[i][j]))));
const find = (st, title) => st.find((s) => s.title === title);
const byName = (rank, name) => rank.find((x) => x.name === name || x.name.startsWith(name));

const CASES = [
  [1, false],
  [2, false],
  [4, false],
  [2, true],
  [4, true],
];

test("Z, assembled from the ranks, equals the unsplit forward pass", () => {
  for (const seed of [7, 1, 99]) {
    const inp = model.inputs(seed);
    const Z = forward(inp);
    for (const [t, sp] of CASES) {
      const st = model.steps(t, sp, inp);
      const lastFwd = st.filter((s) => s.phase === "forward").at(-1);
      const Zs = lastFwd.ranks.map((r) => r.at(-1).m);
      const got = sp ? Zs.reduce((acc, m) => acc.concat(m), []) : Zs[0];
      assert.ok(maxDiff(got, Z) < 1e-12, `t=${t} sp=${sp} seed=${seed}`);
      if (!sp) for (const z of Zs) assert.ok(maxDiff(z, Z) < 1e-12, "every rank holds the same Z");
    }
  }
});

test("dA, dB and dX, assembled from the ranks, equal finite-difference gradients", () => {
  const inp = model.inputs(7);
  const ref = { A: fdGrad(inp, "A"), B: fdGrad(inp, "B"), X: fdGrad(inp, "X") };
  for (const [t, sp] of CASES) {
    const st = model.steps(t, sp, inp);
    const local = find(st, "Local weight gradients").ranks;
    const dA = local[0].find((x) => x.name.startsWith("dA")).m.map((_, k) => local.flatMap((r) => r.find((x) => x.name.startsWith("dA")).m[k]));
    const dB = local.flatMap((r) => r.find((x) => x.name.startsWith("dB")).m);
    const last = st.at(-1).ranks.map((r) => r.at(-1).m);
    const dX = sp ? last.reduce((acc, m) => acc.concat(m), []) : last[0];
    assert.ok(maxDiff(dA, ref.A) < 1e-6, `dA t=${t} sp=${sp}`);
    assert.ok(maxDiff(dB, ref.B) < 1e-6, `dB t=${t} sp=${sp}`);
    assert.ok(maxDiff(dX, ref.X) < 1e-6, `dX t=${t} sp=${sp}`);
    for (const c of st.flatMap((s) => s.check ?? [])) assert.ok(c.maxAbsErr < 1e-12, `${c.label} t=${t} sp=${sp}`);
  }
});

test("bytes per collective and per pass match the ring closed forms", () => {
  const sh4 = model.S * model.H * model.BYTES;
  for (const t of [2, 4]) {
    const tp = model.steps(t, false).filter((s) => s.collective);
    assert.deepEqual(tp.map((s) => s.collective.op), ["all_reduce", "all_reduce"]);
    for (const s of tp) assert.equal(s.collective.bytesPerRank, (2 * (t - 1) * sh4) / t);
    const sp = model.steps(t, true).filter((s) => s.collective);
    for (const s of sp) assert.equal(s.collective.bytesPerRank, ((t - 1) * sh4) / t);
    assert.equal(model.totalBytes(model.steps(t, false)), (4 * (t - 1) * sh4) / t);
    assert.equal(model.totalBytes(model.steps(t, true)), (5 * (t - 1) * sh4) / t);
    assert.equal(model.closedFormBytes(t, false), model.totalBytes(model.steps(t, false)));
    assert.equal(model.closedFormBytes(t, true), model.totalBytes(model.steps(t, true)));
  }
  assert.equal(model.totalBytes(model.steps(1, false)), 0);
});

test("collective order matches the MLP's collectives in the torch.distributed run", () => {
  const short = { all_reduce: "AR", all_gather: "AG", reduce_scatter: "RS" };
  for (const t of [2, 4]) {
    const py = JSON.parse(readFileSync(path.join(raw, `tp-t${t}-kv4-seed0.json`), "utf8"));
    for (const [mode, sp] of [["tp", false], ["sp", true]]) {
      const pyOps = py.modes[mode].collectives.filter((c) => c.label.startsWith("mlp.")).map((c) => `${c.phase}:${short[c.op]}`);
      const ours = model
        .steps(t, sp)
        .filter((s) => s.collective)
        .map((s) => `${s.phase === "forward" ? "fwd" : "bwd"}:${short[s.collective.op]}`);
      assert.deepEqual(ours, pyOps, `t=${t} ${mode}`);
      // Same ring byte ratio per element as the Python accounting.
      const pyUnits = py.modes[mode].collectives.filter((c) => c.label.startsWith("mlp.")).reduce((a, c) => a + c.ring / (c.elem * py.cfg.s * py.cfg.b * py.cfg.h), 0);
      const figUnits = model.totalBytes(model.steps(t, sp)) / (model.BYTES * model.S * model.H);
      assert.ok(Math.abs(pyUnits - figUnits) < 1e-12, `${pyUnits} vs ${figUnits}`);
    }
  }
});

test("render produces a finished figure with disabled controls for every setting", () => {
  for (const [t, sp] of CASES) {
    const html = view.render({ t, sp, caption: "c" });
    assert.match(html, /<figure class="tps"/);
    assert.ok(!/<button(?![^>]*disabled)/.test(html), "every button disabled");
    assert.match(html, /<input type="checkbox" name="sp"[^>]*disabled/);
    assert.match(html, /max \|error\|/);
    const n = model.steps(t, sp).length;
    assert.match(html, new RegExp(`step ${n} of ${n}`));
  }
  const first = view.render({ t: 4, sp: true, step: 1 });
  assert.match(first, /step 1 of 10/);
  assert.match(first, /Input sharded by tokens/);
});
