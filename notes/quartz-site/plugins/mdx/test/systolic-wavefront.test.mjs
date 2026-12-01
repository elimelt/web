// Checks the systolic-array figure's register-level simulation against a
// direct matrix multiply and against the closed forms the note states:
// M + N + K - 2 cycles, cell (i, j) busy for i + j <= t <= i + j + K - 1,
// and utilization K / (M + N + K - 2).
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/systolic-wavefront/model.ts");
const r = await load("components/systolic-wavefront/render.ts");

const direct = (A, B) => {
  const C = A.map(() => B[0].map(() => 0));
  for (let i = 0; i < A.length; i++)
    for (let k = 0; k < B.length; k++)
      for (let j = 0; j < B[0].length; j++) C[i][j] += A[i][k] * B[k][j];
  return C;
};

const shapes = [];
for (let M = 1; M <= 5; M++) for (let N = 1; N <= 5; N++) for (let K = 1; K <= 8; K++) shapes.push({ M, N, K });

test("the array computes AB for every small shape and several seeds", () => {
  for (const s of shapes)
    for (const seed of [1, 7, 99]) {
      const { A, B } = m.matrices(s, seed);
      const states = m.simulate(A, B);
      const T = m.totalCycles(s);
      assert.equal(states.length, T + 1);
      assert.deepEqual(states[T].map((row) => row.map((c) => c.acc)), direct(A, B));
    }
});

test("operands meet with matching k, exactly on the wavefront i + j + k = t", () => {
  for (const s of shapes) {
    const { A, B } = m.matrices(s, 3);
    const states = m.simulate(A, B);
    let busyCellCycles = 0;
    for (let t = 0; t < states.length; t++)
      for (let i = 0; i < s.M; i++)
        for (let j = 0; j < s.N; j++) {
          const { a, b } = states[t][i][j];
          const k = t - i - j;
          const shouldBusy = k >= 0 && k < s.K;
          assert.equal(Boolean(a && b), shouldBusy, `${JSON.stringify(s)} t=${t} (${i},${j})`);
          if (a || b) assert.ok(a && b, "an operand never arrives without its partner");
          if (shouldBusy) {
            assert.equal(a.k, k);
            assert.equal(b.k, k);
            assert.equal(a.v, A[i][k]);
            assert.equal(b.v, B[k][j]);
            busyCellCycles++;
          }
        }
    assert.equal(busyCellCycles, s.M * s.N * s.K);
    // The last multiply happens in cycle T - 1, in the far corner cell.
    const T = m.totalCycles(s);
    assert.ok(m.busy(states[T - 1]) >= 1 && states[T - 1][s.M - 1][s.N - 1].a);
    assert.equal(m.busy(states[T]), 0);
  }
});

test("the note's worked numbers: M = N = K = 4 takes 10 cycles at 40% utilization", () => {
  const s = { M: 4, N: 4, K: 4 };
  assert.equal(m.totalCycles(s), 10);
  const { A, B } = m.matrices(s);
  const busy = m.simulate(A, B).reduce((n, st) => n + m.busy(st), 0);
  assert.equal(busy / (16 * 10), 0.4);
  const v = r.makeView(s, 10);
  assert.match(r.status(v), /checked against a direct multiply/);
  assert.match(r.status(v), /= 40%/);
});

test("the build-time markup renders with controls disabled", () => {
  const html = r.render();
  assert.match(html, /<figure class="sw">/);
  assert.doesNotMatch(html.replace(/<option[^>]*>/g, ""), /<(select|input|button)(?![^>]*disabled)[^>]*>/);
});
