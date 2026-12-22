// Checks the out-of-order stepper's model against two independent
// references: a separately written Python simulator (ooo_reference.py beside
// the note, which produced the fixture) for the cycle of every event, and
// sequential execution for the committed architectural state. Properties
// that hold for any out-of-order core with in-order commit are checked on
// random programs as well.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "ooo-stepper.fixture.json"), "utf8"));
const m = await load("components/ooo-stepper/model.ts");
const { render } = await load("components/ooo-stepper/render.ts");

test("cycle timings match the independent Python simulator", () => {
  assert.ok(fixture.cases.length >= 100);
  for (const [k, c] of fixture.cases.entries()) {
    const run = m.simulate(c.prog, c.config);
    const got = {
      dispatch: run.timing.map((t) => t.dispatch),
      issue: run.timing.map((t) => t.issue),
      ready: run.timing.map((t) => t.ready),
      commit: run.timing.map((t) => t.commit),
      squashed: run.timing.map((t) => t.squashed),
      cycles: run.cycles,
      trap: run.trap,
    };
    assert.deepEqual(got, c.expect, `case ${k}`);
  }
});

test("committed state equals sequential execution, traps are precise", () => {
  for (const [k, c] of fixture.cases.entries()) {
    const run = m.simulate(c.prog, c.config);
    const seq = m.sequential(c.prog);
    assert.deepEqual(run.arch, seq.arch, `case ${k}`);
    assert.equal(run.trap ? run.trap.index : null, seq.trapAt, `case ${k}`);
    if (run.trap) {
      // Everything older than the trap committed; nothing younger did.
      run.timing.forEach((t, i) => assert.equal(t.commit >= 0, i < run.trap.index, `case ${k} instr ${i}`));
    }
  }
});

test("ordering invariants: in-order dispatch and commit, ROB bound, dependences respected", () => {
  for (const [k, c] of fixture.cases.entries()) {
    const { timing, robUse } = m.simulate(c.prog, c.config);
    const committed = timing.filter((t) => t.commit >= 0);
    for (let i = 1; i < committed.length; i++) assert.ok(committed[i].commit >= committed[i - 1].commit, `case ${k}`);
    const dispatched = timing.filter((t) => t.dispatch >= 0);
    for (let i = 1; i < dispatched.length; i++) assert.ok(dispatched[i].dispatch >= dispatched[i - 1].dispatch);
    assert.ok(robUse.every((u) => u <= c.config.robSize), `case ${k}`);
    timing.forEach((t, i) => {
      if (t.issue < 0) return;
      assert.ok(t.issue > t.dispatch);
      if (t.commit >= 0) assert.ok(t.commit >= t.ready);
      // Each source's producer (the latest older writer of that physical register) is ready first.
      for (const p of t.psrc) {
        let j = i - 1;
        while (j >= 0 && timing[j].pdst !== p) j--;
        if (j >= 0) assert.ok(timing[j].ready >= 0 && timing[j].ready <= t.issue, `case ${k} instr ${i}`);
      }
    });
    if (c.config.inOrder) {
      const issued = timing.filter((t) => t.issue >= 0).map((t) => t.issue);
      for (let i = 1; i < issued.length; i++) assert.ok(issued[i] >= issued[i - 1], `case ${k}`);
    }
  }
});

test("the presets show what the note says they show", () => {
  const miss = m.presets.miss;
  const prog = m.programOf(miss);
  const ooo = m.simulate(prog, miss.config);
  const ino = m.simulate(prog, { ...miss.config, inOrder: true });
  assert.ok(ooo.cycles < ino.cycles, `${ooo.cycles} vs ${ino.cycles}`);
  // The mul and its dependents finish while the load is still missing.
  assert.ok(ooo.timing[2].ready <= ooo.timing[0].ready);

  const win = m.presets.window;
  const wprog = m.programOf(win);
  const lat = win.config.missLatency;
  const small = m.simulate(wprog, { ...win.config, robSize: 7 });
  const big = m.simulate(wprog, { ...win.config, robSize: 8 });
  // With 8 entries the second miss starts while the first is outstanding.
  assert.ok(big.timing[7].issue < big.timing[0].ready);
  assert.ok(small.timing[7].issue >= small.timing[0].ready);
  assert.ok(small.cycles - big.cycles >= lat - 2);

  const f = m.presets.fault;
  const frun = m.simulate(m.programOf(f), f.config);
  assert.equal(frun.trap.index, 1);
  // Younger instructions finished before the trap and were squashed anyway.
  assert.ok(frun.timing[2].ready < frun.trap.cycle && frun.timing[2].squashed === frun.trap.cycle);
});

test("render draws every run of a preset in full, with no controls", () => {
  for (const key of Object.keys(m.presets)) {
    const p = m.presets[key];
    const prog = m.programOf(p);
    const html = render({ preset: key });
    assert.match(html, /<figure class="oo"/);
    assert.doesNotMatch(html, /<button|<input|disabled|undefined|NaN/);
    // One grid per variant, each with a row per instruction and a cell per cycle of the longest run.
    const runs = p.variants.map((v) => m.simulate(prog, { ...p.config, ...v.over }));
    const cols = Math.max(...runs.map((r) => r.cycles));
    assert.equal((html.match(/class="oo-grid"/g) ?? []).length, p.variants.length, key);
    assert.equal((html.match(/class="oo-c[" ]/g) ?? []).length, p.variants.length * prog.length * cols, key);
    // Every commit the model makes is drawn as a C, every squash as × or !.
    const commits = runs.reduce((s, r) => s + r.timing.filter((t) => t.commit >= 0).length, 0);
    assert.equal((html.match(/class="oo-c oo-C">C</g) ?? []).length, commits, key);
    const squashed = runs.reduce((s, r) => s + r.timing.filter((t) => t.squashed >= 0).length, 0);
    assert.equal((html.match(/oo-X[^"]*">[×!]</g) ?? []).length, squashed, key);
    for (const r of runs) assert.ok(html.includes(r.trap ? `trap at cycle ${r.trap.cycle}` : `${r.cycles} cycles`));
    for (const line of p.lines) {
      const ins = m.parse(line);
      assert.equal(m.asm(m.parse(m.asm(ins))), m.asm(ins));
    }
  }
  assert.equal(m.presetKey("nope"), "miss");
});

test("the miss figure states both totals, and the fault figure shows the map before and after the trap", () => {
  const miss = render({ preset: "miss" });
  assert.match(miss, /in 16 cycles and in-order issue in 22/);
  const html = render({ preset: "fault" });
  const f = m.presets.fault;
  const prog = m.programOf(f);
  const run = m.simulate(prog, f.config);
  assert.equal((html.match(/class="oo-snap"/g) ?? []).length, 2);
  assert.ok(html.includes(`End of cycle ${run.trap.cycle - 1}, before the trap`));
  // Before the trap the ROB holds the load and everything younger; after it, nothing.
  const before = m.stateAt(prog, run, run.trap.cycle - 1);
  assert.equal(before.rob[0].index, run.trap.index);
  assert.ok(html.includes(`(${before.rob.length} of ${f.config.robSize})`));
  assert.match(html, /\(0 of \d+\)<\/p><div class="oo-chips"><span class="oo-empty">empty/);
  // The map after the trap is the committed map: every register maps to the
  // physical register of its last committed writer, or to itself.
  const after = m.stateAt(prog, run, run.trap.cycle).rat;
  const want = Array.from({ length: m.ARCH_REGS }, (_, r) => r);
  run.timing.forEach((t, i) => {
    if (t.commit >= 0 && m.writes(prog[i])) want[prog[i].rd] = t.pdst;
  });
  assert.deepEqual(after, want);
  const changed = (html.match(/oo-chip oo-changed/g) ?? []).length;
  assert.equal(changed, 2 * before.rat.filter((p, r) => p !== after[r]).length);
});
