// Checks the Meselson-Stahl model against closed forms and against an
// explicit simulation that keeps every molecule of a small culture as a pair
// of labeled strands.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/meselson-stahl-bands/model.ts");
const r = await load("components/meselson-stahl-bands/render.ts");

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-12, `${msg}: ${a} vs ${b}`);
const share = (bands, h) => bands.filter((b) => Math.abs(b.h - h) < 1e-12).reduce((s, b) => s + b.share, 0);
const proto = (steps, heat = false) => ({ steps: steps.map(([medium, generations]) => ({ medium, generations })), heat });

test("after a long 15N phase and n generations in 14N, band shares match the closed forms", () => {
  const G = 30; // 2^-30 of the original light DNA is left: below any test tolerance below
  for (let n = 1; n <= 6; n++) {
    const p = proto([["15N", 14], ["15N", 14], ["15N", 2], ["14N", n]]);
    assert.equal(p.steps.reduce((a, s) => a + s.generations, 0), G + n);
    const semi = m.bands(m.run(p, "semiconservative"), false);
    assert.ok(Math.abs(share(semi, 0.5) - 2 / 2 ** n) < 1e-8, "semiconservative hybrid share is 2/2^n");
    assert.ok(Math.abs(share(semi, 0) - (1 - 2 / 2 ** n)) < 1e-8);
    const cons = m.bands(m.run(p, "conservative"), false);
    assert.ok(Math.abs(share(cons, 1) - 1 / 2 ** n) < 1e-8, "conservative heavy share is 1/2^n");
    assert.ok(Math.abs(share(cons, 0) - (1 - 1 / 2 ** n)) < 1e-8);
    const disp = m.bands(m.run(p, "dispersive"), false);
    assert.equal(disp.length, 1, "dispersive gives one band");
    assert.ok(Math.abs(disp[0].h - 1 / 2 ** n) < 1e-8, "at 15N fraction 1/2^n");
    // Heat: semiconservative and dispersive differ even at n = 1.
    const semiHot = m.bands(m.run({ ...p, heat: true }, "semiconservative"), true);
    assert.ok(Math.abs(share(semiHot, 1) - 1 / 2 ** n) < 1e-8);
  }
});

// Explicit culture: a list of molecules, each a pair of strand labels 0 (14N) or 1 (15N).
function explicit(protocol, hyp) {
  let cells = [[0, 0]];
  for (const s of protocol.steps) {
    const n = s.medium === "15N" ? 1 : 0;
    for (let g = 0; g < s.generations; g++) {
      const next = [];
      for (const [a, b] of cells) {
        if (hyp === "conservative") next.push([a, b], [n, n]);
        else next.push([a, n], [b, n]);
      }
      cells = next;
    }
  }
  return cells;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test("conservative and semiconservative bands equal an explicit molecule-by-molecule culture", () => {
  const rand = rng(11);
  for (let trial = 0; trial < 200; trial++) {
    const steps = [];
    let total = 0;
    const k = 1 + Math.floor(rand() * 4);
    for (let i = 0; i < k && total < 13; i++) {
      const g = 1 + Math.floor(rand() * Math.min(5, 13 - total));
      steps.push([rand() < 0.5 ? "15N" : "14N", g]);
      total += g;
    }
    for (const heat of [false, true]) {
      const p = proto(steps, heat);
      for (const hyp of ["conservative", "semiconservative"]) {
        const cells = explicit(p, hyp);
        const want = new Map();
        const put = (h, w) => want.set(h, (want.get(h) ?? 0) + w);
        for (const [a, b] of cells) {
          if (heat) put(a, 0.5 / cells.length), put(b, 0.5 / cells.length);
          else put((a + b) / 2, 1 / cells.length);
        }
        const got = m.bands(m.run(p, hyp), heat);
        assert.equal(got.length, want.size, JSON.stringify({ steps, heat, hyp }));
        for (const b of got) close(b.share, want.get(b.h), `${hyp} ${JSON.stringify(steps)} h=${b.h}`);
      }
    }
  }
});

test("every hypothesis conserves the mean 15N fraction, which follows h' = (h + n) / 2", () => {
  const rand = rng(5);
  for (let trial = 0; trial < 200; trial++) {
    const steps = Array.from({ length: 1 + Math.floor(rand() * 5) }, () => [rand() < 0.5 ? "15N" : "14N", 1 + Math.floor(rand() * 14)]);
    let h = 0;
    for (const [med, g] of steps) for (let i = 0; i < g; i++) h = (h + (med === "15N" ? 1 : 0)) / 2;
    for (const hyp of m.HYPOTHESES) {
      for (const heat of [false, true]) {
        const b = m.bands(m.run(proto(steps, heat), hyp), heat);
        close(b.reduce((s, x) => s + x.share, 0), 1, "shares sum to 1");
        close(b.reduce((s, x) => s + x.share * x.h, 0), h, `${hyp} mean`);
      }
    }
  }
});

test("the classic protocols are decisive in the way the note says", () => {
  const one = m.predict(proto([["15N", 14], ["14N", 1]]));
  const ex = Object.fromEntries(one.map((p) => [p.hyp, p.excludes]));
  assert.deepEqual(ex.conservative, ["semiconservative", "dispersive"]);
  assert.deepEqual(ex.semiconservative, ["conservative"]);
  assert.equal(m.distinctOutcomes(one), 2);
  const two = m.predict(proto([["15N", 14], ["14N", 2]]));
  assert.equal(m.distinctOutcomes(two), 3, "two generations separate all three");
  const hot = m.predict(proto([["15N", 14], ["14N", 1]], true));
  assert.deepEqual(Object.fromEntries(hot.map((p) => [p.hyp, p.excludes])).dispersive, ["conservative", "semiconservative"]);
  assert.equal(m.distinctOutcomes(m.predict(proto([["14N", 3]]))), 1, "no label, no information");
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="meselson-stahl-bands"/);
  assert.equal((html.match(/class="meselson-stahl-bands-tube"/g) || []).length, 3);
  assert.ok(!/<(button|select|input)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(html, /Partly decisive/);
});
