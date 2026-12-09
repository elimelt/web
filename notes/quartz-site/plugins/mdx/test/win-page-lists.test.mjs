// Checks the Windows page-list simulation against a separate Python
// implementation of the same model (refsim.py in
// content/systems/operating-systems/memory/windows-memory-management-experiments/,
// output saved in win-page-lists.fixture.json), which keeps its lists as
// ordered dictionaries instead of lazy-deletion queues, and against invariants
// that hold whatever the thresholds: every frame is accounted for in every
// pass, a page faults in at most once per pass, and a hard working set maximum
// is never exceeded.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/win-page-lists/model.ts");
const r = await load("components/win-page-lists/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(readFileSync(path.join(here, "win-page-lists.fixture.json"), "utf8"));

const counts = (c) => [c.soft, c.hard, c.first];
const snapRow = (s) => [s.ws, s.standby, s.modified, s.avail0];

test("the packed traces decode to the traces the reference read", () => {
  for (const [name, d] of Object.entries(ref.digest)) {
    const t = r.trace(name);
    assert.equal(t.pages, d.pages, `${name} pages`);
    assert.equal(t.epochs.length, d.epochs, `${name} epochs`);
    let entries = 0;
    let idsum = 0;
    let writes = 0;
    for (let e = 0; e < t.epochs.length; e++) {
      const ids = t.epochs[e];
      entries += ids.length;
      for (let i = 0; i < ids.length; i++) {
        idsum += ids[i];
        writes += t.writes[e][i];
        if (i > 0) assert.ok(ids[i] > ids[i - 1], `${name} epoch ${e} sorted`);
        assert.ok(ids[i] < t.pages);
      }
    }
    assert.equal(entries, d.entries, `${name} entries`);
    assert.equal(idsum, d.idsum, `${name} page id sum`);
    assert.equal(writes, d.writes, `${name} written entries`);
    assert.equal(t.code.reduce((a, b) => a + b, 0), d.code, `${name} code pages`);
  }
});

test("side by side: fault counts and every pass's lists match the Python reference", () => {
  for (const c of ref.side) {
    const res = r.runSide(c.frames, c.cap);
    const label = `${c.frames} frames, cap ${c.cap}`;
    assert.deepEqual(res.phases.map((ph) => ph.map(counts)), c.phases, `${label}: faults`);
    assert.equal(res.writes, c.writes, `${label}: modified page writer`);
    assert.equal(res.repurposed, c.repurposed, `${label}: repurposed`);
    assert.deepEqual(res.snaps.map(snapRow), c.snaps, `${label}: lists per pass`);
  }
});

test("after lunch: every standby configuration matches the Python reference", () => {
  for (const c of ref.lunch) {
    assert.equal(c.frames, r.LUNCH.frames);
    const res = r.runLunch(c.key);
    assert.deepEqual(res.phases.map((ph) => ph.map(counts)), c.phases, `${c.key}: faults`);
    assert.equal(res.writes, c.writes, `${c.key}: writes`);
    assert.equal(res.prefetched, c.prefetched, `${c.key}: prefetched`);
    assert.equal(res.repurposed, c.repurposed, `${c.key}: repurposed`);
    assert.deepEqual(res.snaps.map(snapRow), c.snaps, `${c.key}: lists per pass`);
  }
});

test("frames are conserved and hard maxima hold at every slider position", () => {
  const { min, max, step } = r.SIDE.frames;
  for (let frames = min; frames <= max; frames += step) {
    for (const cap of r.SIDE.caps) {
      const res = r.runSide(frames, cap);
      const passes = m.sideBySide(r.trace(r.SIDE.a), r.trace(r.SIDE.b));
      res.snaps.forEach((s, i) => {
        const held = [0, 1].reduce((t, p) => t + s.ws[p] + s.standby[p] + s.modified[p], 0);
        assert.equal(held + s.avail0, frames, `${frames}/${cap} pass ${i}`);
        if (cap > 0) for (const p of [0, 1]) assert.ok(s.ws[p] <= cap, `ws ${s.ws[p]} > cap ${cap}`);
        // A page is faulted in at most once per pass by the program that runs it.
        for (const [p, e] of passes[i].run) {
          const n = r.trace(p === 0 ? r.SIDE.a : r.SIDE.b).epochs[e].length;
          assert.ok(s.soft[p] + s.hard[p] + s.first[p] <= n);
        }
      });
      // Every page is touched for the first time exactly once.
      assert.equal(res.totals[0].first, r.trace(r.SIDE.a).pages);
      assert.equal(res.totals[1].first, r.trace(r.SIDE.b).pages);
    }
  }
});

test("with memory for both programs nothing is trimmed and no fault is soft or hard", () => {
  const big = r.trace(r.SIDE.a).pages + r.trace(r.SIDE.b).pages + 64;
  const res = m.simulate(
    [
      { trace: r.trace(r.SIDE.a), priority: 5, wsMax: Infinity },
      { trace: r.trace(r.SIDE.b), priority: 5, wsMax: Infinity },
    ],
    m.sideBySide(r.trace(r.SIDE.a), r.trace(r.SIDE.b)),
    { frames: big * 2, priorityLists: true, superfetch: false },
  );
  for (const t of res.totals) assert.deepEqual([t.soft, t.hard], [0, 0]);
  assert.equal(res.repurposed, 0);
});

test("the build-time markup has the figure, its disabled controls and both presets", () => {
  const side = r.render({});
  assert.match(side, /class="winmm"/);
  assert.match(side, /name="frames"[^>]*disabled/);
  assert.match(side, /name="cap"[^>]*disabled/);
  assert.match(side, /Simulation, not Windows/);
  const lunch = r.render({ preset: "lunch" });
  assert.equal((lunch.match(/<button /g) ?? []).length, r.LUNCH.configs.length);
  assert.match(lunch, /aria-pressed="true"/);
  assert.doesNotMatch(side + lunch, /NaN|undefined|Infinity/);
});

test("fault strip: log scale with a fixed top above every count, ticks inside the strip", () => {
  assert.equal(r.stripHeight(0, 1000), 0);
  assert.ok(Math.abs(r.stripHeight(1000, 1000) - r.stripHeight(5000, 1000)) < 1e-9, "counts above the top are clamped");
  // a pass with 3 faults is about a fifth of the strip, not 0.2% of it
  assert.ok(r.stripHeight(3, 1000) / r.stripHeight(1000, 1000) > 0.15);
  for (const [f, c] of [[1024, 512], [2048, 0], [1024, 0]]) {
    const res = r.runSide(f, c);
    for (const s of res.snaps) assert.ok(s.hard[0] + s.hard[1] + s.soft[0] + s.soft[1] <= r.STRIP_MAX.side, `${f}/${c}`);
  }
  const svg = r.sideChart(2048, 0, r.runSide(2048, 0));
  for (const t of ["0", "10", "100", "1000"]) assert.match(svg, new RegExp(`text-anchor="end">${t}</text>`));
});

test("working set maximum slider speaks the maximum, not its position", () => {
  assert.equal(r.capText(0), "no hard maximum");
  assert.equal(r.capText(512), "hard maximum 512 pages per program");
  assert.match(r.render({}), /aria-valuetext="no hard maximum"/);
});
