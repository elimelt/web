// The ARQ trace figure: the TypeScript slot model against the independent
// Python reference (retransmission-experiments/arq_model.py beside the note),
// the closed forms against long simulated runs, and the markup.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./load.mjs";

const fx = JSON.parse(readFileSync(new URL("./arq-trace.fixture.json", import.meta.url), "utf8"));
const model = await load("components/arq-trace/model.ts");
const render = await load("components/arq-trace/render.ts");

const CODE = { lost: "L", new: "N", discard: "D", dup: "U", flight: "F" };
const params = (c) => ({ proto: c.proto, W: c.W, a: c.a, p: c.p, seed: c.seed, timeout: c.timeout });

test("loss draws match the Python hash bit for bit", () => {
  for (const [s, q, k, u] of fx.loss_u) assert.equal(model.lossU(s, q, k), u, `seed ${s} seq ${q} k ${k}`);
});

test("traces match the Python reference exactly", () => {
  for (const c of fx.traces) {
    const run = model.simulate(params(c), fx.horizon);
    const got = run.sends.map((x) => [x.t, x.seq, x.k, CODE[x.outcome]]);
    assert.deepEqual(got, c.sends, `${c.proto} W=${c.W} a=${c.a} p=${c.p}`);
    assert.deepEqual(run.deliveredAt, c.delivered);
  }
});

test("long runs match the Python reference", () => {
  for (const c of fx.long) {
    const e = model.efficiency(params(c), fx.long_horizon);
    assert.ok(Math.abs(e - c.eff) < 1e-12, `${c.proto} W=${c.W}: ${e} vs ${c.eff}`);
    assert.ok(Math.abs(model.closedForm(c.proto, c.W, c.a, c.p, c.timeout) - c.closed) < 1e-12);
  }
});

test("receiver delivers every frame once and in order; sender never exceeds the window", () => {
  for (const proto of ["gbn", "sr"]) {
    for (const W of [1, 3, 9, 20]) {
      const P = { proto, W, a: 3, p: 0.2, seed: 11 };
      const run = model.simulate(P, 3000);
      const accepted = run.sends.filter((x) => x.outcome === "new").map((x) => x.seq);
      if (proto === "gbn") assert.deepEqual(accepted, accepted.map((_, i) => i));
      else assert.equal(new Set(accepted).size, accepted.length);
      const byT = new Map(run.sends.map((x) => [x.t, x]));
      run.baseAt.forEach((b, t) => {
        const x = byT.get(t);
        if (x) assert.ok(x.seq >= b && x.seq < b + W, `slot ${t}: seq ${x.seq} outside [${b}, ${b + W})`);
      });
      for (let i = 1; i < run.deliveredAt.length; i++) assert.ok(run.deliveredAt[i] >= run.deliveredAt[i - 1]);
    }
  }
});

test("Go-Back-N and stop-and-wait match their closed forms; Selective Repeat does once W >= K + R", () => {
  const mean = (P) => [1, 2, 3, 4].reduce((s, seed) => s + model.efficiency({ ...P, seed }, 40000), 0) / 4;
  for (const p of [0.02, 0.1, 0.25]) {
    for (const [proto, W] of [["gbn", 1], ["gbn", 12], ["sr", 1]]) {
      const e = mean({ proto, W, a: 4, p, timeout: 10 });
      const c = model.closedForm(proto, W, 4, p, 10);
      assert.ok(Math.abs(e - c) / c < 0.03, `${proto} W=${W} p=${p}: sim ${e.toFixed(4)} vs closed ${c.toFixed(4)}`);
    }
  }
  // With no loss every window of at least R slots fills the link once the
  // first frame arrives (1 + a slots of start-up); W = 8 < R sends 8 frames
  // per 9-slot round trip.
  for (const proto of ["gbn", "sr"]) {
    assert.equal(model.simulate({ proto, W: 9, a: 4, p: 0, seed: 1 }, 5000).deliveredAt.length, 5000 - 5 + 1);
    assert.equal(model.simulate({ proto, W: 8, a: 4, p: 0, seed: 1 }, 9000).deliveredAt.length, 999 * 8 + 5);
  }
  // Selective Repeat with a window between R and K + R blocks during each recovery.
  const small = mean({ proto: "sr", W: 12, a: 4, p: 0.05, timeout: 10 });
  const big = mean({ proto: "sr", W: 64, a: 4, p: 0.05, timeout: 10 });
  assert.ok(small < 0.85 && Math.abs(big - 0.95) < 0.01, `W=12 ${small}, W=64 ${big}`);
});

test("closed forms at the textbook parameters", () => {
  // timer equal to the round trip: stop-and-wait (1 - p) / (1 + 2a), Go-Back-N (1 - p) / (1 + 2ap)
  const a = 5;
  const p = 0.1;
  assert.ok(Math.abs(model.closedForm("gbn", 1, a, p) - (1 - p) / (1 + 2 * a)) < 1e-12);
  assert.ok(Math.abs(model.closedForm("gbn", 20, a, p) - (1 - p) / (1 + 2 * a * p)) < 1e-12);
  assert.ok(Math.abs(model.closedForm("sr", 20, a, p) - (1 - p)) < 1e-12);
});

test("the figure marks where the closed forms do not hold", () => {
  // a = 4, timer 11: R = 9, K = 12, so Go-Back-N needs W >= 12 and Selective Repeat W >= 21.
  const at = (W) => render.initialState({ w: W, a: 4, p: 0.1 });
  assert.equal(model.closedFormHolds("gbn", 12, 4, 11), true);
  assert.equal(model.closedFormHolds("gbn", 11, 4, 11), false);
  assert.equal(model.closedFormHolds("sr", 20, 4, 11), false);
  assert.equal(model.closedFormHolds("sr", 21, 4, 11), true);
  for (const proto of ["gbn", "sr"]) assert.equal(model.closedFormHolds(proto, 1, 4, 11), true);
  const def = render.summary(at(12));
  assert.match(def, /<th scope="row">Selective Repeat<\/th><td>≤ 90%<\/td>/);
  assert.match(def, /<th scope="row">Go-Back-N<\/th><td>\d+%<\/td>/);
  assert.match(def, /upper bound \(≤, dashed\) below W = K \+ R = 21/);
  assert.match(render.effChart(at(12)), /class="arqtr-cf arqtr-sr arqtr-bound"/);
  const small = render.summary(at(8));
  assert.match(small, /<th scope="row">Go-Back-N<\/th><td>–<\/td>/);
  assert.doesNotMatch(render.effChart(at(8)), /arqtr-cf arqtr-gbn/);
  const big = render.summary(at(24));
  assert.doesNotMatch(big, /≤|upper bound/);
  assert.doesNotMatch(render.effChart(at(24)), /arqtr-bound/);
  // The note reserves three lines on the page and five or six on a phone.
  let longest = 0;
  for (let W = 1; W <= render.W_MAX; W++)
    for (let a = 1; a <= render.A_MAX; a++) {
      const html = render.summary({ ...render.initialState({}), W, a });
      const note = html.match(/<p class="arqtr-note">([^<]*)<\/p>/)[1];
      longest = Math.max(longest, note.length);
    }
  assert.ok(longest <= 235, `longest note ${longest}`);
});

test("render: build-time markup is complete, disabled and uses unique prefixes", () => {
  const html = render.render({});
  assert.match(html, /^<figure class="arqtr"/);
  for (const part of ['data-part="gbn"', 'data-part="sr"', 'data-part="eff"', 'data-part="summary"']) assert.ok(html.includes(part), part);
  for (const name of ["W", "a", "p"]) assert.match(html, new RegExp(`<input type="range" name="${name}"[^>]*disabled`));
  assert.ok(!/class="(?!arqtr)[a-z]/.test(html.replace(/class="arqtr[^"]*"/g, "")), "every class starts with arqtr");
  assert.ok(!html.includes("NaN") && !html.includes("undefined"));
});

test("render: every preset and slider extreme renders finite numbers", () => {
  for (const W of [1, 24]) for (const a of [1, 8]) for (const p of [0, 0.3]) {
    const html = render.render({ w: W, a, p });
    assert.ok(!html.includes("NaN") && !html.includes("Infinity"), `W=${W} a=${a} p=${p}`);
  }
  const narrow = render.panels(render.initialState({}), render.W_NARROW);
  assert.ok(!narrow.includes("NaN"));
});

test("measured points are the means and ranges of the raw UDP runs", () => {
  const raw = readFileSync(
    new URL("../../../../content/systems/networks/2-direct-links/retransmission-experiments/results.jsonl", import.meta.url),
    "utf8",
  )
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  const s = render.initialState({});
  for (const [proto, W] of [["gbn", 1], ["gbn", 12], ["sr", 12], ["sr", 32]]) {
    const m = render.measuredFor({ ...s, W, a: 4 }, proto);
    assert.ok(m, `${proto} W=${W}`);
    for (const pt of m.points) {
      const runs = raw.filter((r) => r.W === W && r.p === pt.p && (W === 1 || r.proto === proto)).map((r) => r.eff);
      assert.equal(runs.length, 3, `${proto} W=${W} p=${pt.p}`);
      const mean = runs.reduce((x, y) => x + y, 0) / runs.length;
      assert.ok(Math.abs(mean - pt.mean) < 6e-5 && Math.abs(Math.min(...runs) - pt.min) < 6e-5 && Math.abs(Math.max(...runs) - pt.max) < 6e-5);
      assert.ok(render.P_STEPS.includes(pt.p));
    }
  }
  assert.equal(render.measuredFor({ ...s, W: 32, a: 4 }, "gbn"), undefined);
});
