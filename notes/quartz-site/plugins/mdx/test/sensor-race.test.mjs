// Checks the openat sensor figure: data.ts against results.jsonl and
// sleepable-load.txt beside the note, the measured bars against medians taken
// straight from the file, and the timeline simulation against the expected
// outcome for a write before copy 1, between the copies and after copy 2,
// in both directions, and for the page-not-present scenario.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/systems/security/runtime-monitoring-experiments");
const lines = readFileSync(path.join(dir, "results.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const data = await load("components/sensor-race/data.ts");
const model = await load("components/sensor-race/model.ts");
const view = await load("components/sensor-race/render.ts");

test("data.ts equals results.jsonl, row by row, and the verifier message", () => {
  assert.equal(data.ROWS.length, lines.length);
  data.ROWS.forEach((row, i) => {
    const raw = lines[i];
    assert.equal(row.run, Math.floor(i / 3) + 1);
    for (const [k, v] of Object.entries(row)) if (k !== "run") assert.equal(v, raw[k], `line ${i + 1} ${k}`);
  });
  assert.ok(readFileSync(path.join(dir, "sleepable-load.txt"), "utf8").includes(data.VERIFIER));
});

test("every call is in exactly one category", () => {
  for (const r of data.ROWS) {
    const c = model.categories(r);
    assert.equal(c.match + c["saw-a-opened-b"] + c["saw-b-opened-a"] + c["read-failed"], r.iter - r.open_fail - r.missing);
    assert.equal(r.mismatch, r.saw_a_opened_b + r.saw_b_opened_a);
  }
});

test("bars: each run's counts and the per-category median over the 5 runs", () => {
  const med = (xs) => [...xs].sort((a, b) => a - b)[2];
  const field = { match: "match", "saw-a-opened-b": "saw_a_opened_b", "saw-b-opened-a": "saw_b_opened_a", "read-failed": "bpf_fail" };
  for (const c of model.CONDITIONS) {
    const raw = lines.filter((l) => l.mode === c);
    assert.equal(raw.length, 5);
    for (const b of model.bars(c, "median")) assert.equal(b.value, med(raw.map((l) => l[field[b.cat]])), `${c} ${b.cat}`);
    for (let run = 1; run <= 5; run++) {
      for (const b of model.bars(c, run)) assert.equal(b.value, raw[run - 1][field[b.cat]], `${c} run ${run} ${b.cat}`);
    }
  }
});

test("the measured facts the note quotes", () => {
  const f = model.facts();
  assert.equal(f.cleanMismatch, 0);
  assert.equal(f.openFail, 0);
  assert.equal(f.missing, 0);
  assert.equal(f.calls, 1_500_000);
  assert.equal(f.faultEfault, f.faultCalls);
  assert.equal(f.faultEfault, 500_000);
  assert.equal(f.raceMismatchMin.toFixed(3), "0.409");
  assert.equal(f.raceMismatchMax.toFixed(3), "0.450");
  assert.ok(f.raceAShareMin > 0.49 && f.raceAShareMax < 0.51);
  for (const r of model.rowsOf("fault")) assert.equal(r.opened_b, r.iter);
});

test("simulation: before copy 1, between the copies, after copy 2", () => {
  const { copy1, copy2 } = model.timeline("race");
  assert.ok(copy1 < copy2);
  const sim = (write, from = "a") => model.simulate({ scenario: "race", write, from });
  // before copy 1: both copies see the new byte
  let o = sim(copy1 - 1);
  assert.deepEqual([o.copy1, o.opened, o.lsm, o.verdict, o.phase], [{ ok: true, ch: "b" }, "b", "b", "match", "before-copy-1"]);
  // between: the sensor logs the old path, the kernel opens the new one
  o = sim(copy1);
  assert.deepEqual([o.copy1, o.opened, o.lsm, o.verdict, o.phase], [{ ok: true, ch: "a" }, "b", "b", "saw-a-opened-b", "between"]);
  o = sim(copy2 - 1, "b");
  assert.deepEqual([o.copy1, o.opened, o.lsm, o.verdict], [{ ok: true, ch: "b" }, "a", "a", "saw-b-opened-a"]);
  // after copy 2: nothing changes for this call
  o = sim(copy2);
  assert.deepEqual([o.copy1, o.opened, o.verdict, o.phase], [{ ok: true, ch: "a" }, "a", "match", "after-copy-2"]);
  // every write time: the LSM hook always sees the opened file, and only a write between the copies mismatches
  for (let w = 0; w <= model.END; w++) {
    for (const from of ["a", "b"]) {
      const r = sim(w, from);
      assert.equal(r.lsm, r.opened);
      assert.equal(r.opened, r.copy2);
      assert.equal(r.verdict !== "match", copy1 <= w && w < copy2, `w=${w}`);
    }
  }
});

test("simulation: page not present", () => {
  for (const from of ["a", "b"]) {
    for (const write of [0, 20, 50, 100]) {
      const o = model.simulate({ scenario: "fault", write, from });
      assert.deepEqual(o.copy1, { ok: false, err: -14 });
      assert.equal(o.copy2, from);
      assert.equal(o.opened, from);
      assert.equal(o.lsm, from);
      assert.equal(o.verdict, "read-failed");
    }
  }
  const t = model.timeline("fault");
  const fault = t.steps.find((s) => s.key === "fault");
  assert.ok(t.copy1 < fault.from && fault.to <= t.copy2, "copy 2 comes after the page fault");
});

test("every preset renders with disabled controls and no em dash", () => {
  const presets = [
    {},
    { show: "timeline" },
    { show: "timeline", scenario: "fault" },
    { show: "timeline", write: 5 },
    { show: "timeline", write: "90", direction: "ba" },
    { show: "measured" },
    { show: "measured", run: 3 },
    { show: "measured", run: "2" },
  ];
  for (const p of presets) {
    const html = view.render(p);
    assert.match(html, /<figure class="snr"/);
    assert.ok(!/<(input|button)\b(?![^>]*\bdisabled\b)[^>]*>/.test(html), `${JSON.stringify(p)}: a control is not disabled`);
    assert.ok(!html.includes("\u2014"));
    const s = view.stateFrom(p);
    if (s.show !== "measured") assert.ok(html.includes("simulated time"));
    if (s.show !== "timeline") assert.equal((html.match(/class="snr-barrow"/g) ?? []).length, 12);
  }
  assert.ok(view.render({ show: "timeline", write: 26 }).includes("Mismatch: the log names /tmp/tt/a"));
  assert.ok(view.render({ show: "timeline", scenario: "fault" }).includes("read failed, −14 (EFAULT)"));
  assert.deepEqual(view.stateFrom({ write: 500, run: 9 }), { show: "both", scenario: "race", write: 100, from: "a", run: "median" });
});
