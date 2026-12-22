// Checks the careful-file-transfer simulation against the closed forms in the
// end-to-end note, and checks which faults each arrangement of checks
// detects, exhaustively over fault locations and check placements.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/e2e-check-path/model.ts");
const r = await load("components/e2e-check-path/render.ts");

const lossy = (p, opts = {}) => {
  const c = m.blank();
  c.link.link1.loss = p;
  Object.assign(c.link.link1, opts);
  c.e2e = !opts.arq;
  return c;
};

test("binomial and negative-binomial samplers match closed forms", async () => {
  const { mulberry32 } = await load("shared/random.ts");
  const rand = mulberry32(7);
  const N = 20000;
  for (const [n, q] of [[1000, 0.001], [1000, 0.01], [50, 0.3]]) {
    let s = 0, s2 = 0;
    for (let i = 0; i < N; i++) {
      const k = m.binomial(rand, n, q);
      s += k;
      s2 += k * k;
    }
    const mean = s / N, v = s2 / N - mean * mean;
    const se = Math.sqrt((n * q * (1 - q)) / N);
    assert.ok(Math.abs(mean - n * q) < 5 * se, `binomial mean ${mean} vs ${n * q}`);
    assert.ok(Math.abs(v / (n * q * (1 - q)) - 1) < 0.08, `binomial variance ${v}`);
  }
  for (const [n, f] of [[1000, 0.01], [200, 0.25]]) {
    let s = 0;
    for (let i = 0; i < N; i++) s += m.failuresBefore(rand, n, f);
    const want = (n * f) / (1 - f);
    const se = Math.sqrt((n * f) / (1 - f) ** 2 / N);
    assert.ok(Math.abs(s / N - want) < 5 * se, `failures ${s / N} vs ${want}`);
  }
});

test("closed forms from the note: (1-p)^1000, 2.7 and about 23,000 attempts, 1000/(1-p) sends", () => {
  assert.ok(Math.abs(m.attemptSuccess(lossy(0.001)) - 0.999 ** 1000) < 1e-15);
  assert.equal(m.expectedAttempts(lossy(0.001)).toFixed(1), "2.7");
  const e = m.expectedAttempts(lossy(0.01));
  assert.ok(e > 23000 && e < 23300, `${e}`);
  assert.ok(Math.abs(m.attemptSuccess(lossy(0.01)) - 4.3e-5) < 0.05e-5);
});

test("simulated attempts and sends agree with the closed forms", () => {
  // p = 0.001, end-to-end retry only: geometric attempts with mean 1/(1-p)^1000.
  let st = m.simulate(lossy(0.001));
  const mean = st.attempts / st.transfers;
  const P = 0.999 ** 1000;
  const se = Math.sqrt((1 - P) / P ** 2 / st.transfers);
  assert.equal(st.transfers, m.MAX_TRANSFERS);
  assert.ok(Math.abs(mean - 1 / P) < 4 * se, `attempts ${mean} vs ${1 / P}`);
  assert.ok(Math.abs(st.sends.link1 / st.attempts - 1000) < 1e-9, "each attempt sends all 1,000 packets on link 1");
  // p = 0.01 with link retransmission: 1000/(1-p) sends, one attempt, nothing lost.
  st = m.simulate(lossy(0.01, { arq: true }));
  assert.equal(st.attempts, st.transfers);
  assert.equal(st.incomplete, 0);
  const sends = st.sends.link1 / st.transfers;
  assert.ok(Math.abs(sends - 1000 / 0.99) < 1, `sends ${sends}`);
  // p = 0.01 with end-to-end retry only: about 23,000 attempts per file.
  st = m.simulate(lossy(0.01), 5);
  const a = st.attempts / st.transfers;
  const P2 = 0.99 ** 1000;
  assert.ok(Math.abs(a - 1 / P2) < 4 * Math.sqrt((1 - P2) / P2 ** 2 / st.transfers), `attempts ${a} over ${st.transfers}`);
  assert.equal(st.gaveUp, 0);
});

test("how the work is sliced does not change the result", () => {
  const c = lossy(0.001);
  const whole = m.simulate(c, 11);
  const st = m.emptyStats();
  const rand = (() => {
    let a = 11 >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();
  while (!st.done) m.advance(c, rand, st, 7);
  assert.deepEqual(st, whole);
});

test("detection, exhaustively over every fault location and every placement of checks", () => {
  const faults = [...m.NODE_FAULTS.map((f) => ({ node: f })), { noise: "link1" }, { noise: "link2" }];
  for (const f of faults) {
    for (let mask = 0; mask < 32; mask++) {
      const c = m.blank();
      if (f.node) c.fault[f.node] = true;
      else c.link[f.noise].noise = true;
      c.link.link1.hop = !!(mask & 1);
      c.link.link2.hop = !!(mask & 2);
      c.link.link1.arq = !!(mask & 4);
      c.link.link2.arq = !!(mask & 8);
      c.e2e = !!(mask & 16);
      const st = m.simulate(c, 100 + mask);
      const label = JSON.stringify({ f, mask });
      // Only a hop checksum on the very link where the damage happens covers it.
      const hopCovers = f.noise ? c.link[f.noise].hop : false;
      if (c.e2e) {
        assert.equal(st.corrupt, 0, label);
        assert.equal(st.gaveUp, 0, label);
        // Damage forces retries, unless the hop check and retransmission on its link repair it first.
        if (hopCovers && c.link[f.noise].arq) assert.equal(st.attempts, st.transfers, label);
        else assert.ok(st.attempts > st.transfers, `${label}: damage forces retries`);
      } else if (hopCovers) {
        assert.equal(st.corrupt, 0, label);
        // The hop check turns damage into loss; retransmission on that link recovers it.
        if (c.link[f.noise].arq) assert.equal(st.incomplete, 0, label);
        else assert.ok(st.incomplete > 0, label);
      } else {
        assert.ok(st.corrupt > 0, `${label}: damage outside every hop check goes undetected`);
        assert.equal(st.incomplete, 0, label);
      }
    }
  }
});

test("the MIT arrangement delivers about 1 - 0.999^1000 of files damaged", () => {
  const st = m.simulate(m.presetMit());
  const want = 1 - 0.999 ** 1000;
  const se = Math.sqrt((want * (1 - want)) / st.transfers);
  assert.ok(Math.abs(st.corrupt / st.transfers - want) < 4 * se);
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="e2e-check-path"/);
  assert.ok(!/<(button|select|input)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(html, /Delivered damaged, undetected/);
  assert.equal((html.match(/class="e2e-check-path-card/g) || []).length, 7);
  assert.equal(r.big(23164.3), "23,164");
  assert.equal(r.big(2.3e7), "2.3 × 10⁷");
});
