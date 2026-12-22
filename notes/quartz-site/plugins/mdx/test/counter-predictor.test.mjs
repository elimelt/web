// Checks the counter predictor figure. Its outcome windows must be exactly
// what pick_branches.py cut from the recorded gzip trace, and the in-browser
// counters must agree with two independent references: the closed form for a
// 1-bit counter (it misses exactly when an outcome differs from the one
// before) and a literal 2-bit transition table.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const lab = path.join(here, "../../../../content/hardware/computer-architecture/branch-prediction-lab");
const windows = JSON.parse(readFileSync(path.join(lab, "figure-windows.json"), "utf8"));

const model = await load("components/counter-predictor/model.ts");
const { render, readout } = await load("components/counter-predictor/render.ts");
const { mulberry32 } = await load("shared/random.ts");

// Next state of a 2-bit counter, written out as a table: [not taken, taken].
const TABLE = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 3],
];

function reference2(start, outcomes) {
  let s = start;
  let misses = 0;
  for (const c of outcomes) {
    const t = c === "T" ? 1 : 0;
    if ((s >= 2 ? 1 : 0) !== t) misses++;
    s = TABLE[s][t];
  }
  return misses;
}

function reference1(start, outcomes) {
  let prev = start === 1 ? "T" : "N";
  let misses = 0;
  for (const c of outcomes) {
    if (c !== prev) misses++;
    prev = c;
  }
  return misses;
}

const misses = (bits, start, outcomes) => model.replay(bits, start, outcomes).filter((s) => !s.hit).length;

test("the presets are the recorded windows, unchanged", () => {
  assert.deepEqual(Object.keys(model.presets).sort(), Object.keys(windows).sort());
  for (const [key, w] of Object.entries(windows)) {
    const p = model.presets[key];
    assert.equal(p.outcomes, w.outcomes, key);
    assert.equal(p.offset, w.offset, key);
    assert.deepEqual({ 1: p.start[1], 2: p.start[2] }, { 1: w.start["1"], 2: w.start["2"] }, key);
    assert.deepEqual(p.whole, w.whole, key);
    assert.equal(p.outcomes.length, 64);
  }
});

test("a period-8 pattern costs a 1-bit counter two misses per period and a 2-bit counter one", () => {
  const p = model.presets.loop;
  assert.equal(misses(1, p.start[1], p.outcomes), 16);
  assert.equal(misses(2, p.start[2], p.outcomes), 8);
});

test("the counters match the independent references on the presets and on random sequences", () => {
  for (const p of Object.values(model.presets)) {
    assert.equal(misses(1, p.start[1], p.outcomes), reference1(p.start[1], p.outcomes));
    assert.equal(misses(2, p.start[2], p.outcomes), reference2(p.start[2], p.outcomes));
  }
  const rand = mulberry32(7);
  for (let trial = 0; trial < 500; trial++) {
    const bias = rand();
    const len = 1 + Math.floor(rand() * 80);
    let seq = "";
    for (let i = 0; i < len; i++) seq += rand() < bias ? "T" : "N";
    const s1 = rand() < 0.5 ? 0 : 1;
    const s2 = Math.floor(rand() * 4);
    assert.equal(misses(1, s1, seq), reference1(s1, seq));
    assert.equal(misses(2, s2, seq), reference2(s2, seq));
  }
});

const count = (html, re) => (html.match(re) ?? []).length;

test("the build renders every group finished: one column per execution, one shaded cell per miss", () => {
  const html = render();
  assert.equal(count(html, /<section class="cp-group/g), 4);
  const groups = html.split('<section class="cp-group').slice(1);
  const runs = [...model.ORDER.map((k) => model.presets[k]), { outcomes: model.parsePattern("TTTN").outcomes, start: model.FRESH }];
  groups.forEach((group, n) => {
    const { outcomes, start } = runs[n];
    const [wide, narrow] = group.split("<svg").slice(1);
    assert.match(wide, /class="cp-svg cp-wide" data-per="64"/);
    assert.match(narrow, /class="cp-svg cp-narrow" data-per="32"/);
    for (const g of [wide, narrow]) {
    assert.equal(count(g, /<rect class="cp-[tn]"/g), 64);
    assert.equal(count(g, /<rect class="cp-t"/g), [...outcomes].filter((c) => c === "T").length);
    const m1 = misses(1, start[1], outcomes);
    const m2 = misses(2, start[2], outcomes);
    assert.equal(count(g, /<rect class="cp-miss"/g), m1 + m2);
    const counts = [...g.matchAll(/<text class="cp-count"[^>]*>(\d+)</g)].map((x) => Number(x[1]));
    assert.deepEqual(counts, [m1, m2]);
    assert.match(g, /data-part="cursor"[^>]*visibility="hidden"/);
    }
    assert.equal(count(narrow, /<path class="cp-line"/g), 4, "two bands of two counters");
  });
  assert.match(html, /<input type="text" name="pattern" value="TTTN"[^>]*disabled/);
  assert.doesNotMatch(html, /<button/, "no replay controls");
  assert.doesNotMatch(html, /\sid="/, "no page-global ids");
});

test("the loop branch's misses: the exit costs the 1-bit counter two, the 2-bit counter one", () => {
  const p = model.presets.loop;
  const one = model.replay(1, p.start[1], p.outcomes);
  const two = model.replay(2, p.start[2], p.outcomes);
  p.outcomes.split("").forEach((c, i) => {
    assert.equal(two[i].hit, c === "T", "2-bit misses exactly the not-taken exits");
    const prev = i === 0 ? (p.start[1] === 1 ? "T" : "N") : p.outcomes[i - 1];
    assert.equal(one[i].hit, c === "T" && prev === "T", "1-bit misses each exit and the execution after it");
  });
});

test("the state line passes through each counter's state before every execution", () => {
  const p = model.presets.correlated;
  const html = render();
  const g = html.split('<section class="cp-group').slice(1)[2].split("<svg")[1];
  const [line1, line2] = [...g.matchAll(/<path class="cp-line" d="([^"]+)"/g)].map((x) => x[1]);
  const ys = (d) => [...d.matchAll(/[MV](?:[\d.]+ )?([\d.]+)/g)].map((x) => Number(x[1]));
  for (const [bits, d] of [[1, line1], [2, line2]]) {
    const before = model.replay(bits, p.start[bits], p.outcomes).map((s) => s.before);
    const levels = [...new Set(ys(d))].sort((a, b) => b - a); // bottom (state 0) first
    assert.equal(ys(d).length, 64);
    ys(d).forEach((y, i) => assert.equal(levels.indexOf(y), [...new Set(before)].sort().indexOf(before[i]), `${bits}-bit, execution ${i}`));
  }
});

test("patterns: parsed, repeated to 64, rejected with a message", () => {
  assert.equal(model.parsePattern("tn").outcomes, "TN".repeat(32));
  assert.equal(model.parsePattern("T T N").outcomes.length, 64);
  assert.equal(model.parsePattern("TTTTTTN").outcomes.slice(0, 14), "TTTTTTNTTTTTTN");
  for (const bad of ["", "TX", "T".repeat(65)]) assert.equal(model.parsePattern(bad).ok, false);
  // The note: a strict alternation makes both fresh counters miss every execution.
  const tn = model.parsePattern("TN").outcomes;
  assert.equal(misses(1, model.FRESH[1], tn), 64);
  assert.equal(misses(2, model.FRESH[2], tn), 64);
});

test("readout names both counters' states at an execution", () => {
  const p = model.presets.loop;
  const text = readout(p.outcomes, p.start, 7);
  assert.match(text, /^Execution 8: went not taken\./);
  assert.match(text, /1-bit: in 1 \(last went taken\), predicted taken, missed, now 0\./);
  assert.match(text, /2-bit: in 11 \(strongly taken\), predicted taken, missed, now 10\./);
});
