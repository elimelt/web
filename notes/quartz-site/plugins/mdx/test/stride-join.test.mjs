// Checks the stride join figure's schedulers against stride-join.gen.py, an
// independent exact-fraction implementation written from Waldspurger (1995),
// and checks the error bounds and lottery statistics the note states.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/stride-join/model.ts");
const { render } = await load("components/stride-join/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const fixture = JSON.parse(readFileSync(new URL("./stride-join.fixture.json", import.meta.url), "utf8"));

const encode = (ran) => ran.map((x) => (x < 0 ? "." : String(x))).join("");

test("the model uses the reference's tickets and stride constant", () => {
  assert.deepEqual(m.CLIENTS.map((c) => c.tickets), fixture.tickets);
  assert.equal(m.L, fixture.L);
});

test("every rule matches the Python reference quantum by quantum", () => {
  for (const c of fixture.cases) {
    for (const rule of ["global", "naive", "lottery"]) {
      const run = m.simulate(c.toggles, rule, c.seed, m.CLIENTS, c.k);
      assert.equal(encode(run.ran), c[rule].ran, `${rule} on ${JSON.stringify(c.toggles)}`);
      run.worst.forEach((w, i) => assert.ok(Math.abs(w - c[rule].worst[i]) < 1e-6, `${rule} worst ${i}`));
      run.err.forEach((e, i) => assert.ok(Math.abs(e[e.length - 1] - c[rule].final[i]) < 1e-6, `${rule} final ${i}`));
    }
  }
});

function randomToggles(r, k, maxEvents) {
  return m.CLIENTS.map(() => {
    const ts = new Set();
    const n = Math.floor(r() * (maxEvents + 1));
    for (let j = 0; j < n; j++) ts.add(Math.floor(r() * k));
    return [...ts].sort((a, b) => a - b);
  });
}

test("with the global-pass rule no client's error grows with time or with the events", () => {
  // Property over random event sequences: the worst error stays under 2 quanta
  // for runs of 400 and of 3,000 quanta alike, while the naive rule's grows.
  const r = mulberry32(7);
  let worstShort = 0;
  let worstLong = 0;
  let naiveLong = 0;
  for (let s = 0; s < 1500; s++) {
    const short = randomToggles(r, 400, 6);
    worstShort = Math.max(worstShort, ...m.simulate(short, "global", 1, m.CLIENTS, 400).worst);
    if (s < 150) {
      const long = randomToggles(r, 3000, 12);
      worstLong = Math.max(worstLong, ...m.simulate(long, "global", 1, m.CLIENTS, 3000).worst);
      naiveLong = Math.max(naiveLong, ...m.simulate(long, "naive", 1, m.CLIENTS, 3000).worst);
    }
  }
  assert.ok(worstShort < 2, `short runs: ${worstShort}`);
  assert.ok(worstLong < 2, `long runs: ${worstLong}`);
  assert.ok(naiveLong > 100, `naive long runs: ${naiveLong}`);
});

test("with a fixed set of clients the pairwise error stays below one quantum", () => {
  // Waldspurger (1995), section 3.3.1: |pairwise error| <= max(wi, wj) / (wi + wj) < 1.
  const run = m.simulate([[0], [0], [0], [0]], "global", 1, m.CLIENTS, 600);
  const got = [0, 0, 0, 0];
  for (const who of run.ran) {
    got[who] += 1;
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const wi = m.CLIENTS[i].tickets;
        const wj = m.CLIENTS[j].tickets;
        const pair = got[i] - ((got[i] + got[j]) * wi) / (wi + wj);
        assert.ok(Math.abs(pair) <= Math.max(wi, wj) / (wi + wj) + 1e-12);
      }
    }
  }
});

test("a newcomer starting its pass from zero runs alone until its pass catches up", () => {
  // A, B and C run from quantum 0; D (4 tickets) joins at 40. With passes from
  // zero D's pass is far behind the others', so it takes every quantum for a
  // while; with the global pass it gets about its 4/10 share at once.
  const tg = [[0], [0], [0], [40]];
  const naive = m.simulate(tg, "naive");
  const glob = m.simulate(tg, "global");
  const run = (r) => {
    let n = 0;
    for (let q = 40; r.ran[q] === 3; q++) n++;
    return n;
  };
  // Before 40, pass of A grows by L/3 per run; at 40 the passes are about 40/6 * L
  // so D runs about (40/6 * L) / (L/4) = 26.7 quanta in a row.
  assert.ok(run(naive) >= 25 && run(naive) <= 28, `naive run ${run(naive)}`);
  assert.ok(run(glob) <= 1, `global run ${run(glob)}`);
});

test("lottery error variance matches the binomial sum", () => {
  const tg = [[0], [0, 30], [10, 60], [20]];
  const k = 100;
  const n = 4000;
  for (let i = 0; i < 4; i++) {
    let s = 0;
    let s2 = 0;
    for (let seed = 1; seed <= n; seed++) {
      const e = m.simulate(tg, "lottery", seed).err[i][k];
      s += e;
      s2 += e * e;
    }
    const mean = s / n;
    const variance = s2 / n - mean * mean;
    const expect = m.lotteryVariance(tg, i, k);
    assert.ok(Math.abs(mean) < 4 * Math.sqrt(expect / n), `mean ${mean}`);
    assert.ok(Math.abs(variance / expect - 1) < 0.08, `client ${i}: ${variance} vs ${expect}`);
  }
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render({ caption: "x" });
  assert.match(html, /<figure class="stride-join">/);
  assert.equal((html.match(/<svg/g) || []).length, 2);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "buttons start disabled");
  assert.ok(!/tabindex=/.test(html), "lanes are not focusable before the script");
  assert.match(html, /Largest error: 1\.00 quanta with the global pass/);
  assert.equal((html.match(/class="sj-err"/g) || []).length, 2 * 3 * 4);
});
