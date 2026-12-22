// Checks the AllReduce figure's chunk schedule against ring_reference.py, a
// separate Python replay of the schedule in the note's harness
// (allreduce_bench.py); its per-NIC timing against closed forms of the
// bandwidth model, for equal and for random NIC rates; and that the measured
// marks replay the recorded runs.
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

// A small seeded generator, independent of the figure's code.
function rng(seed) {
  let x = seed >>> 0;
  return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test("with unequal NICs the ring is set by its slowest NIC and the server by W0's, matching the closed forms", () => {
  let cases = 0;
  for (const n of m.WORKERS) {
    const rand = rng(n * 97);
    for (let k = 0; k < 200; k++) {
      const bw = Array.from({ length: n }, () => m.clampBw(m.BW_MIN + rand() * (1 - m.BW_MIN)));
      const ring = m.timed("ring", n, bw);
      const ps = m.timed("ps", n, bw);
      const lo = Math.min(...bw);
      assert.ok(Math.abs(ring.total - (2 * (n - 1)) / n / lo) < 1e-12, `ring n=${n} ${bw}`);
      // Reduce: W0 receives N - 1 buffers while each other worker sends one; broadcast mirrors it.
      const psClosed = 2 * Math.max((n - 1) / bw[0], ...bw.slice(1).map((b) => 1 / b));
      assert.ok(Math.abs(ps.total - psClosed) < 1e-12, `ps n=${n} ${bw}`);
      const slowest = bw.indexOf(lo);
      for (const st of ring.steps) assert.equal(st.bound, slowest);
      assert.equal(ring.steps.length, 2 * (n - 1));
      assert.equal(ps.steps.length, 2);
      cases++;
    }
    for (const algo of m.ALGOS) {
      const equal = m.timed(algo, n, new Array(n).fill(1));
      assert.ok(Math.abs(equal.total - m.modelTime(algo, n)) < 1e-12);
      const last = m.run(algo, n).at(-1);
      assert.deepEqual(equal.sent, last.sent);
      assert.deepEqual(equal.recv, last.recv);
    }
  }
  assert.ok(cases >= 1000);
  // A slower non-server worker leaves the server's time unchanged until its rate falls below B/(N - 1).
  assert.equal(m.timed("ps", 4, [1, 1, 0.4, 1]).total, m.modelTime("ps", 4));
  assert.ok(m.timed("ps", 4, [1, 1, 0.3, 1]).total > m.modelTime("ps", 4));
});

test("NIC rates snap to the figure's steps and stay in range", () => {
  assert.equal(m.clampBw(0.149), 0.15);
  assert.equal(m.clampBw(0.02), m.BW_MIN);
  assert.equal(m.clampBw(1.4), 1);
  assert.equal(m.clampBw(0.7000000001), 0.7);
});

test("the build renders the equal-NIC case with measured marks and nothing enabled", () => {
  for (const n of m.WORKERS) {
    const html = r.render({ n });
    assert.equal((html.match(/role="slider"/g) || []).length, n);
    assert.equal((html.match(/class="ar-spoke"/g) || []).length, n - 1);
    assert.equal((html.match(/class="ar-link"/g) || []).length, n, "one ring link per worker, none marked slow");
    assert.ok(!/tabindex=/.test(html));
    assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "a control is enabled at build time");
    assert.equal((html.match(/class="ar-seg"/g) || []).length, 2 * (n - 1) + 2);
    assert.equal((html.match(/class="ar-mark"/g) || []).length, 2);
    for (const algo of m.ALGOS) assert.ok(html.includes(`(measured ${m.measured(algo, n).median.toFixed(2)} s)`));
    const ratio = html.match(/Parameter server ÷ ring: <b>([\d.]+)<\/b>/);
    assert.equal(Number(ratio[1]), n);
    assert.match(html, new RegExp(`${n} workers`));
  }
  assert.match(r.render({ n: 99 }), /data-n="4"/);
});

test("slowing one NIC redraws the ring link as slow and drops the measured marks", () => {
  const s = { n: 5, bw: [1, 1, 0.5, 1, 1] };
  const svg = r.diagram(s, true);
  assert.equal((svg.match(/tabindex="0"/g) || []).length, 5);
  assert.equal((svg.match(/class="ar-link ar-link-slow"/g) || []).length, 2, "W1 to W2 and W2 to W3");
  assert.match(svg, /aria-valuenow="50" aria-valuetext="62.5 MB\/s"/);
  const b = r.bars(s);
  assert.ok(!/ar-mark/.test(b));
  assert.match(b, /set by W2's NIC/);
  // Ring 1.6/0.5 = 3.2 units, server 8 units: ratio 2.5.
  assert.match(b, /Parameter server ÷ ring: <b>2\.50<\/b>/);
  for (const v of svg.matchAll(/ (?:x|cx|x1|x2)="([-\d.]+)"/g)) assert.ok(Number(v[1]) >= 0 && Number(v[1]) <= r.VIEW);
});

test("adding and removing workers keeps the others' NICs", () => {
  const s = { n: 3, bw: [0.5, 1, 0.25] };
  assert.deepEqual(r.resize(s, 4), { n: 4, bw: [0.5, 1, 0.25, 1] });
  assert.deepEqual(r.resize(s, 2), { n: 2, bw: [0.5, 1] });
  assert.deepEqual(r.resize({ n: 6, bw: [1, 1, 1, 1, 1, 1] }, 7).n, 6);
});
