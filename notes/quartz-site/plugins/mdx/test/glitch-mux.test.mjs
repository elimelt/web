// Checks the multiplexer simulation against a separate time-stepped Python
// simulator (glitch-mux.gen.py, output committed as the fixture) on the unit
// delays and 200 random delay assignments, checks the trace the note gives,
// checks the consensus term against every delay assignment, and checks the
// build-time markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/glitch-mux/model.ts");
const r = await load("components/glitch-mux/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./glitch-mux.fixture.json", import.meta.url), "utf8"));
const delaysOf = (code) => Object.fromEntries(m.GATE_IDS.map((id, i) => [id, Number(code[i])]));
const compact = (w) => [String(w.init), ...w.changes.map(([t, v]) => `${t}:${v}`)].join(" ");

test("every signal matches the reference simulator", () => {
  assert.equal(fixture.length, 202);
  for (const c of fixture) {
    const run = m.simulate(delaysOf(c.delays), c.consensus);
    for (const sig of Object.keys(c.waves)) assert.equal(compact(run.waves[sig]), c.waves[sig], `${c.delays} ${c.consensus} ${sig}`);
  }
});

test("unit delays reproduce the note's trace", () => {
  const run = m.simulate(m.UNIT, false);
  const w = (s) => compact(run.waves[s]);
  assert.equal(w("SELN"), "0 1:1 17:0");
  assert.equal(w("w0"), "1 1:0 17:1");
  assert.equal(w("w1"), "0 2:1 18:0");
  assert.equal(w("w2"), "1 2:0 3:1");
  assert.equal(w("VN"), "0 3:1 4:0");
  assert.equal(w("V"), "1 4:0 5:1");
  assert.deepEqual(m.glitches(run), [[4, 5]]);
  assert.equal(m.settle(run, 0, m.RISE), 5);
});

test("over all 3^7 delay assignments the consensus term removes every glitch, and without it the glitches follow a closed form", () => {
  const ids = m.GATE_IDS;
  let risingGlitches = 0;
  for (let k = 0; k < 3 ** 7; k++) {
    const d = {};
    let x = k;
    for (const id of ids) {
      d[id] = 1 + (x % 3);
      x = Math.floor(x / 3);
    }
    assert.deepEqual(m.glitches(m.simulate(d, true)), []);
    const g = m.glitches(m.simulate(d, false));
    // the OR sees both inputs at 0 for g1 + a2 - a1 ns after SEL falls, or for
    // a1 - g1 - a2 ns after it rises; an inertial gate passes a pulse at least
    // as wide as its delay, and keeps its width
    const passes = (w) => w >= d.o1 && w >= d.n1 && w >= d.g3;
    const fall = d.g1 + d.a2 - d.a1;
    const rise = d.a1 - d.g1 - d.a2;
    const expect = [];
    if (passes(fall)) expect.push([d.a1 + d.o1 + d.n1 + d.g3, d.g1 + d.a2 + d.o1 + d.n1 + d.g3]);
    if (passes(rise)) expect.push([m.RISE + d.g1 + d.a2 + d.o1 + d.n1 + d.g3, m.RISE + d.a1 + d.o1 + d.n1 + d.g3]);
    assert.deepEqual(g, expect, JSON.stringify(d));
    if (passes(rise)) risingGlitches++;
  }
  assert.ok(risingGlitches > 0);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="gm"/);
  assert.match(html, /V = 0 from 4 to 5 ns/);
  const ctl = html.match(/<g class="gm-(badge|add)"[^>]*>/g);
  assert.equal(ctl.length, 7);
  for (const g of ctl) assert.match(g, /aria-disabled="true"/);
  assert.doesNotMatch(r.render({ consensus: "true" }), /V = 0 from/);
});
