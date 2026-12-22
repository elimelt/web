// Checks the retry lab's model against independent references: brute
// enumeration of every sequence of send outcomes (also as the calls a reader
// can build on the diagram), a Monte Carlo run of the sampler, and the Linux
// measurements in
// rpc-experiments/sem-results.json (kernel drops on loopback).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/retry-lab/model.ts");
const r = await load("components/retry-lab/render.ts");
const { MEASURED } = await load("components/retry-lab/data.ts");
const { mulberry32 } = await load("shared/random.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const raw = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/distributed-systems/foundations/rpc-experiments/sem-results.json"), "utf8"),
);

function enumerate(q, rr, sends, mode) {
  const p = { lost: q, orphan: (1 - q) * rr, success: (1 - q) * (1 - rr) };
  const ok = new Array(m.BINS).fill(0);
  const fail = new Array(m.BINS).fill(0);
  const walk = (i, k, prob) => {
    const execs = (x) => Math.min(mode === "amo" ? Math.min(x, 1) : x, m.BINS - 1);
    if (i === sends) {
      fail[execs(k)] += prob;
      return;
    }
    ok[execs(k + 1)] += prob * p.success;
    walk(i + 1, k, prob * p.lost);
    walk(i + 1, k + 1, prob * p.orphan);
  };
  walk(0, 0, 1);
  return { ok, fail };
}

test("distribution equals brute-force enumeration", () => {
  for (const mode of ["alo", "amo"])
    for (const q of [0, 0.05, 0.3, 0.7, 1])
      for (const rr of [0, 0.1, 0.5, 1])
        for (let sends = 1; sends <= 8; sends++) {
          const d = m.distribution({ q, r: rr, sends, mode });
          const e = enumerate(q, rr, sends, mode);
          for (let b = 0; b < m.BINS; b++) {
            assert.ok(Math.abs(d.ok[b] - e.ok[b]) < 1e-12, `${mode} ${q} ${rr} ${sends} ok[${b}]`);
            assert.ok(Math.abs(d.fail[b] - e.fail[b]) < 1e-12, `${mode} ${q} ${rr} ${sends} fail[${b}]`);
          }
          const total = d.ok.reduce((a, b) => a + b, 0) + d.fail.reduce((a, b) => a + b, 0);
          assert.ok(Math.abs(total - 1) < 1e-12);
        }
});

test("closed forms: success probability and mean executions", () => {
  for (const [q, rr, n] of [[0.2, 0.2, 4], [0.5, 0.1, 3], [0, 0.3, 6]]) {
    const s = (1 - q) * (1 - rr);
    const d = m.distribution({ q, r: rr, sends: n, mode: "alo" });
    assert.ok(Math.abs(d.pOk - (1 - (1 - s) ** n)) < 1e-12);
    // Each send happens with prob (1-s)^i and executes with prob 1-q.
    const sends = (1 - (1 - s) ** n) / s;
    assert.ok(Math.abs(d.meanSends - sends) < 1e-12);
    assert.ok(Math.abs(d.meanExec - (1 - q) * sends) < 1e-12);
    const amo = m.distribution({ q, r: rr, sends: n, mode: "amo" });
    assert.ok(Math.abs(amo.meanExec - (1 - q ** n)) < 1e-12);
    assert.equal(amo.pDup, 0);
  }
});

test("the sampler the diagram draws agrees with the distribution", () => {
  for (const mode of ["alo", "amo"]) {
    const p = { q: 0.2, r: 0.3, sends: 4, mode };
    const d = m.distribution(p);
    const u = mulberry32(11);
    const N = 200000;
    const counts = new Array(m.BINS).fill(0);
    let ok = 0;
    for (let i = 0; i < N; i++) {
      const t = m.sampleCall(p, u);
      counts[Math.min(t.executions, m.BINS - 1)]++;
      if (t.ok) ok++;
      assert.equal(t.executions, t.sends.filter((s) => s.executed).length);
      if (mode === "amo") assert.ok(t.executions <= 1);
    }
    for (let b = 0; b < m.BINS; b++) {
      const pb = d.ok[b] + d.fail[b];
      const sd = Math.sqrt((pb * (1 - pb)) / N);
      assert.ok(Math.abs(counts[b] / N - pb) < 5 * sd + 1e-9, `${mode} bin ${b}`);
    }
    assert.ok(Math.abs(ok / N - d.pOk) < 5 * Math.sqrt((d.pOk * (1 - d.pOk)) / N));
  }
});

test("embedded data has every loss setting from sem-results.json", () => {
  const settings = new Set(raw.results.filter((x) => !x.crash_ms).map((x) => `${x.mode} ${x.q} ${x.r}`));
  assert.equal(MEASURED.length, settings.size);
  for (const x of MEASURED) {
    assert.ok(settings.has(`${x.mode} ${x.q} ${x.r}`));
    assert.ok(m.LOSS_STEPS.includes(x.q) && m.LOSS_STEPS.includes(x.r));
    const runs = raw.results.filter((y) => !y.crash_ms && y.mode === x.mode && y.q === x.q && y.r === x.r);
    const mean = runs.reduce((a, y) => a + y.dup, 0) / runs.length;
    assert.ok(Math.abs(x.dup[0] - mean) < 1e-6);
  }
});

test("model predicts every measurement within sampling error", () => {
  for (const x of MEASURED) {
    const d = m.distribution({ q: x.q, r: x.r, sends: m.MEASURED_SENDS, mode: x.mode });
    const n = x.runs * x.calls;
    const check = (name, meas, pred) => {
      const sd = Math.sqrt(Math.max(pred * (1 - pred), 1 / n) / n);
      assert.ok(Math.abs(meas - pred) < 4 * sd, `${x.mode} q=${x.q} r=${x.r} ${name}: measured ${meas}, model ${pred}`);
    };
    check("ok", x.ok[0], d.pOk);
    check("dup", x.dup[0], d.pDup);
    check("failExec", x.failExec[0], d.pFailExecuted);
    for (let b = 0; b < m.BINS; b++) check(`hist${b}`, x.hist[b][0], d.ok[b] + d.fail[b]);
  }
});

/** Every drop pattern the reader can set on the diagram, as (mode, drops). */
function* patterns() {
  for (let mask = 0; mask < 256; mask++) {
    const req = [0, 1, 2, 3].map((i) => Boolean(mask & (1 << i)));
    const rep = [0, 1, 2, 3].map((i) => Boolean(mask & (1 << (i + 4))));
    yield { req, rep };
  }
}

test("the calls the reader can build cover every outcome once, with probabilities that add up to the exact distribution", () => {
  for (const mode of ["alo", "amo"]) {
    const seen = new Map();
    for (const drops of patterns()) {
      const t = r.traceFor({ mode, drops });
      seen.set(t.sends.map((x) => x.outcome).join(","), t);
    }
    // Every sequence of at most 4 sends that stops at the first success: 4 sends of lost or orphan (2^4), or a success after 0..3 of them.
    assert.equal(seen.size, 16 + 1 + 2 + 4 + 8);
    const d = m.distribution({ q: m.FIG_Q, r: m.FIG_R, sends: r.SENDS, mode });
    const ok = new Array(m.BINS).fill(0);
    const fail = new Array(m.BINS).fill(0);
    let total = 0;
    for (const t of seen.values()) {
      const p = m.traceProbability(t, m.FIG_Q, m.FIG_R);
      (t.ok ? ok : fail)[r.binOf(t)] += p;
      total += p;
    }
    assert.ok(Math.abs(total - 1) < 1e-12);
    for (let b = 0; b < m.BINS; b++) {
      assert.ok(Math.abs(ok[b] - d.ok[b]) < 1e-12, `${mode} ok ${b}`);
      assert.ok(Math.abs(fail[b] - d.fail[b]) < 1e-12, `${mode} fail ${b}`);
    }
  }
});

test("render opens on a lost reply and a resend, with every control disabled until the script runs", () => {
  const html = r.render({});
  assert.match(html, /<figure class="rtl" data-mode="alo">/);
  assert.doesNotMatch(html, /tabindex|NaN|undefined/);
  assert.equal((html.match(/role="switch"/g) || []).length, 4);
  assert.equal((html.match(/role="switch"[^>]*aria-disabled="true"/g) || []).length, 4);
  assert.equal((html.match(/<button[^>]*disabled>/g) || []).length, 2);
  assert.doesNotMatch(html, /<input/);
  const s = r.initialState({});
  const t = r.traceFor(s);
  assert.deepEqual(t.sends.map((x) => x.outcome), ["orphan", "success"]);
  assert.equal(t.executions, 2);
  assert.equal(r.traceFor({ ...s, mode: "amo" }).executions, 1);
  assert.match(r.outcome(s), /reply after 2 sends.*ran the procedure twice/);
  assert.ok(r.outcome(s).includes(r.pct(m.FIG_R * (1 - m.FIG_Q) * (1 - m.FIG_Q) * (1 - m.FIG_R))));
  // The outlined bin is the call's execution count, in the chart of the server's semantics only.
  assert.equal((html.match(/class="rtl-hitbin"/g) || []).length, 1);
  assert.ok(r.bars("alo", 2).includes("rtl-hitbin") && !r.bars("amo", null).includes("rtl-hitbin"));
  // Both semantics were measured at the figure's setting, and the diamonds are drawn.
  for (const mode of ["alo", "amo"]) {
    assert.ok(r.measuredFor(mode));
    assert.equal((r.bars(mode).match(/class="rtl-meas"/g) || []).length, m.BINS);
  }
  const live = r.ladder(s, r.W, true);
  assert.equal((live.match(/tabindex="0"/g) || []).length, 4);
  assert.doesNotMatch(live, /aria-disabled/);
});

test("an error reports both ways it can arise, with the exact probabilities", () => {
  const all = { req: [true, true, true, true], rep: [false, false, false, false] };
  for (const mode of ["alo", "amo"]) {
    const text = r.outcome({ mode, drops: all });
    const d = m.distribution({ q: m.FIG_Q, r: m.FIG_R, sends: r.SENDS, mode });
    assert.match(text, /error after 4 sends.*zero times/);
    assert.ok(text.includes(`no execution has probability ${r.pct(d.pFailNone)}`));
    assert.ok(text.includes(`at least one ${r.pct(d.pFailExecuted)}`));
    assert.ok(Math.abs(d.pFailNone - m.FIG_Q ** 4) < 1e-12);
  }
});

test("svg text fits the viewBox and does not collide, for every call at both widths", () => {
  const sizes = { "rtl-label": 12.5, "rtl-axis": 12.5, "rtl-note": 11.5, "rtl-tick": 11.5, "rtl-val": 12, "rtl-dup-text": 12, "rtl-fail": 12 };
  for (const mode of ["alo", "amo"])
    for (const drops of patterns())
      for (const width of [r.W, r.W_NARROW]) {
        const svg = r.ladder({ mode, drops }, width, true);
        const boxes = texts(svg, sizes);
        assert.deepEqual(overflow(boxes, viewBox(svg)), []);
        assert.deepEqual(overlaps(boxes), []);
      }
  for (const mode of ["alo", "amo"]) {
    const svg = r.bars(mode, 1);
    const boxes = texts(svg, sizes);
    assert.deepEqual(overflow(boxes, viewBox(svg)), [], mode);
    assert.deepEqual(overlaps(boxes), [], mode);
  }
});
