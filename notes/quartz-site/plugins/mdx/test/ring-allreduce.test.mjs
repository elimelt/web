// Checks the ring AllReduce stepper against ring_reference.py, a separate
// Python replay of the chunk schedule in the note's harness
// (allreduce_bench.py), against the closed forms of the bandwidth model, and
// checks that the measured line replays the recorded runs.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/ring-allreduce/model.ts");
const r = await load("components/ring-allreduce/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "ring-allreduce.fixture.json"), "utf8"));
const expDir = path.join(here, "../../../../content/ml/training-systems/distributed-training-experiments");

test("every intermediate grid matches the Python replay of the harness", () => {
  for (const n of m.WORKERS) {
    for (const algo of m.ALGOS) {
      const steps = m.run(algo, n);
      const want = fixture[String(n)][algo];
      assert.equal(steps.length, want.length, `${algo} ${n} step count`);
      steps.forEach((st, i) => {
        assert.deepEqual(
          st.grid.map((row) => row.map((c) => c.value)),
          want[i],
          `${algo} n=${n} step ${i}`,
        );
      });
    }
  }
});

test("every worker ends with the exact sum, each contribution counted once", () => {
  for (const n of m.WORKERS) {
    for (const algo of m.ALGOS) {
      const last = m.run(algo, n).at(-1);
      for (let w = 0; w < n; w++) {
        for (let c = 0; c < n; c++) {
          assert.equal(last.grid[w][c].mask, m.full(n));
          assert.equal(last.grid[w][c].value, m.columnSum(n, c));
        }
      }
    }
  }
});

test("ring ReduceScatter leaves worker r with chunk r+1 fully summed", () => {
  for (const n of m.WORKERS) {
    const st = m.run("ring", n)[n - 1];
    assert.equal(st.phase, "reduce-scatter");
    for (let w = 0; w < n; w++) {
      const full = st.grid[w].map((c, i) => (c.mask === m.full(n) ? i : -1)).filter((i) => i >= 0);
      assert.deepEqual(full, [(w + 1) % n]);
    }
  }
});

test("NIC bytes and step times match the bandwidth model's closed forms", () => {
  for (const n of m.WORKERS) {
    const ring = m.run("ring", n);
    assert.equal(ring.length - 1, 2 * (n - 1));
    const lr = ring.at(-1);
    for (let w = 0; w < n; w++) {
      assert.equal(lr.sent[w] / n, (2 * (n - 1)) / n);
      assert.equal(lr.recv[w] / n, (2 * (n - 1)) / n);
    }
    assert.ok(Math.abs(lr.time - m.modelTime("ring", n)) < 1e-12);
    const ps = m.run("ps", n).at(-1);
    assert.equal(ps.recv[0] / n, n - 1);
    assert.equal(ps.sent[0] / n, n - 1);
    for (let w = 1; w < n; w++) assert.equal(ps.sent[w] / n, 1);
    assert.ok(Math.abs(ps.time - m.modelTime("ps", n)) < 1e-12);
    // Both algorithms move the same total number of bytes.
    const total = (st) => st.sent.reduce((a, b) => a + b, 0);
    assert.equal(total(lr), total(ps));
  }
});

test("the build renders step 0 with every control disabled", () => {
  const html = r.render({ algo: "ring", n: 4 });
  assert.equal((html.match(/class="ar-cell/g) || []).length, 16);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "a control is enabled at build time");
  assert.match(html, /Step 0 of 6/);
  const ps = r.render({ algo: "ps", n: 6 });
  assert.equal((ps.match(/class="ar-cell/g) || []).length, 36);
  assert.match(ps, /Step 0 of 2/);
  assert.match(r.render({ n: 99, algo: "x" }), /data-algo="ring" data-n="4"/);
});

test("the summary matches medians recomputed from the raw runs", () => {
  const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    const k = s.length;
    return k % 2 ? s[(k - 1) / 2] : (s[k / 2 - 1] + s[k / 2]) / 2;
  };
  const rows = [];
  for (const f of readdirSync(expDir).filter((f) => /^ring-ps-n.*\.csv$/.test(f))) {
    const lines = readFileSync(path.join(expDir, f), "utf8").trim().split("\n");
    const head = lines[0].split(",");
    for (const l of lines.slice(1)) rows.push(Object.fromEntries(l.split(",").map((v, i) => [head[i], v])));
  }
  assert.ok(rows.length > 0);
  assert.ok(rows.every((x) => x.correct === "True"));
  for (const s of m.MEASURED) {
    const xs = rows.filter((x) => +x.n === s.n && +x.rate === s.rate && x.algo === s.algo && +x.bytes === s.bytes).map((x) => +x.seconds);
    assert.equal(xs.length, s.runs);
    assert.ok(Math.abs(median(xs) - s.median) < 1e-6, `${s.algo} ${s.n} ${s.bytes}`);
  }
});

test("the measured line quotes the recorded medians for every worker count", () => {
  for (const n of m.WORKERS) {
    for (const algo of m.ALGOS) {
      const got = m.measured(algo, n);
      assert.ok(got, `no 64 MiB run for ${algo} n=${n}`);
      assert.ok(got.runs >= 5);
      assert.ok(r.measuredLine(algo, n).includes(`${got.median.toFixed(2)} s`));
    }
  }
});

test("the paced 64 MiB runs sit just above the bandwidth term, as the note states", () => {
  for (const n of m.WORKERS) {
    for (const algo of m.ALGOS) {
      const got = m.measured(algo, n);
      const model = (m.modelTime(algo, n) * m.BIG) / m.RATE;
      const excess = got.median / model - 1;
      assert.ok(excess > 0.01 && excess < 0.052, `${algo} n=${n}: ${excess}`);
    }
    const ratio = m.measured("ps", n).median / m.measured("ring", n).median;
    assert.ok(ratio > n - 0.25 && ratio < n + 0.05, `ratio ${ratio} at n=${n}`);
  }
});

test("the NIC line reports one NIC's own counts, and the ring's NICs all match", () => {
  for (const n of m.WORKERS) {
    for (const st of m.run("ring", n)) {
      assert.ok(st.sent.every((x) => x === st.sent[0]) && st.recv.every((x) => x === st.recv[0]));
    }
    // After the reduce, the server has received N−1 buffers and sent nothing.
    const ps1 = m.run("ps", n)[1];
    const line = r.meters("ps", n, ps1);
    assert.ok(line.startsWith("W0's NIC so far: sent <b>0 M</b>"), line);
    assert.ok(line.includes(`received <b>${n - 1} M</b>`), line);
  }
});

test("two workers read as both, not all 2", () => {
  for (const algo of m.ALGOS) {
    const steps = m.run(algo, 2);
    steps.forEach((_, i) => {
      const text = r.phase(algo, 2, steps, i);
      assert.ok(!/all 2\b/.test(text), text);
    });
  }
  const ring = m.run("ring", 2);
  assert.match(r.phase("ring", 2, ring, 1), /summed over both workers/);
  assert.match(r.phase("ps", 2, m.run("ps", 2), 1), /W1 sends both chunks/);
});
