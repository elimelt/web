// Checks the Windows page-list simulation against a separate Python
// implementation of the same model (refsim.py in
// content/systems/operating-systems/memory/windows-memory-management-experiments/,
// output saved in win-page-lists.fixture.json), which keeps its lists as
// ordered dictionaries instead of lazy-deletion queues, and against invariants
// that hold whatever the thresholds: every frame is accounted for in every
// pass, a page faults in at most once per pass, and a hard working set maximum
// is never exceeded. The page-life view is checked the same way: the Python
// reference records every event of gcc's pages in each of the figure's rows
// (make_pagelife_fixture.py, output in win-page-lists.pagelife.json), and the
// lives must add up to the aggregate counts.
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

test("frames are conserved and hard maxima hold in every reference case and figure row", () => {
  const cases = [...ref.side.map((c) => [c.frames, c.cap]), ...r.SIDE.rows.map((c) => [c.frames, c.cap])];
  for (const [frames, cap] of cases) {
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

// ---- page lives -----------------------------------------------------------

const life = JSON.parse(readFileSync(path.join(here, "win-page-lists.pagelife.json"), "utf8"));
const FLAGS = ["first", "soft", "hard", "trim", "write", "repurpose", "prefetch"];

/** The same summary make_pagelife_fixture.py writes, computed from the model's Life. */
function summarize(L) {
  const counts = Object.fromEntries(FLAGS.map((f) => [f, 0]));
  const soft = new Array(L.pages).fill(0);
  const hard = new Array(L.pages).fill(0);
  for (let t = 0; t < L.passes; t++) {
    for (let p = 0; p < L.pages; p++) {
      const e = L.events[t * L.pages + p];
      FLAGS.forEach((f, b) => {
        if ((e >> b) & 1) counts[f]++;
      });
      soft[p] += (e >> 1) & 1;
      hard[p] += (e >> 2) & 1;
    }
  }
  let digest = 0;
  for (let p = 0; p < L.pages; p++) digest += (p + 1) * (soft[p] * 1000 + hard[p]);
  const sample = {};
  for (let p = 0; p < L.pages; p += 91) {
    const runs = [];
    const events = [];
    for (let t = 0; t < L.passes; t++) {
      const st = L.state[t * L.pages + p];
      if (runs.length && runs.at(-1)[0] === st) runs.at(-1)[1]++;
      else runs.push([st, 1]);
      const e = L.events[t * L.pages + p];
      if (e) events.push([t, e]);
    }
    sample[p] = { states: runs, events };
  }
  return { counts, digest, sample };
}

test("every row's page lives match the Python reference (event counts, per-page digest, sampled lives)", () => {
  const rows = [
    ...r.SIDE.rows.map((c, i) => [`side ${c.key}`, () => r.runSide(c.frames, c.cap, 0), life.side[i], () => assert.deepEqual([c.frames, c.cap], [life.side[i].frames, life.side[i].cap])]),
    ...r.LUNCH.configs.map((c, i) => [`lunch ${c.key}`, () => r.runLunch(c.key, 0), life.lunch[i], () => assert.equal(c.key, life.lunch[i].key)]),
  ];
  for (const [label, run, want, same] of rows) {
    same();
    const got = summarize(run().life);
    assert.deepEqual(got.counts, want.counts, `${label}: event counts`);
    assert.equal(got.digest, want.digest, `${label}: per-page fault digest`);
    assert.deepEqual(got.sample, want.sample, `${label}: sampled lives`);
  }
});

test("page lives add up to the aggregate counts and list sizes", () => {
  for (const res of [r.runSide(1024, 0, 0), r.runSide(2048, 512, 0), r.runLunch("fetch", 0)]) {
    const L = res.life;
    const n = { soft: 0, hard: 0, first: 0, prefetch: 0 };
    for (let i = 0; i < L.events.length; i++) {
      const e = L.events[i];
      if (e & m.EV_SOFT) n.soft++;
      if (e & m.EV_HARD) n.hard++;
      if (e & m.EV_FIRST) n.first++;
      if (e & m.EV_PREFETCH) n.prefetch++;
    }
    assert.deepEqual([n.soft, n.hard, n.first], [res.totals[0].soft, res.totals[0].hard, res.totals[0].first]);
    assert.equal(n.prefetch > 0, res.prefetched > 0);
    res.snaps.forEach((s, t) => {
      const count = (st) => {
        let k = 0;
        for (let p = 0; p < L.pages; p++) if (L.state[t * L.pages + p] === st) k++;
        return k;
      };
      if (count(m.GONE) === 0) {
        assert.equal(count(m.WS), s.ws[0], `pass ${t} working set`);
        assert.equal(count(m.STANDBY), s.standby[0], `pass ${t} standby`);
        assert.equal(count(m.MODIFIED), s.modified[0], `pass ${t} modified`);
      }
    });
  }
});

test("the build-time markup: one track and one disabled radio per row, the page map, and a starting page whose rows differ", () => {
  for (const [preset, rows] of [["side", r.SIDE.rows.length], ["lunch", r.LUNCH.configs.length]]) {
    const html = r.render({ preset });
    assert.match(html, /Simulation, not Windows/);
    assert.equal((html.match(/<svg class="wpl-track"/g) ?? []).length, rows);
    assert.equal((html.match(/<input type="radio" name="color"[^>]*disabled>/g) ?? []).length, rows);
    assert.equal((html.match(/name="color"[^>]* checked/g) ?? []).length, 1);
    assert.match(html, /<button type="button" name="prev"[^>]*disabled>/);
    assert.match(html, /<svg class="wpl-grid"[^>]*tabindex="-1"[^>]*aria-valuemax="3639"/);
    assert.match(html, /<form class="wpl-form"/); // radios are scoped to the figure, so two copies coexist
    assert.doesNotMatch(html, /NaN|undefined|Infinity|\sid="/);
  }
  const side = r.render({ preset: "side" });
  assert.match(side, /gcc: 215 soft, 476 hard/);
  assert.match(side, /gcc: 19,833 soft, 446 hard/);
  const lunch = r.render({ preset: "lunch" });
  assert.match(lunch, /gcc's second run: 353 soft, 2,718 hard/);
  assert.match(lunch, /gcc's second run: 46 soft, 442 hard/);
  assert.match(lunch, /gcc's second run: 3,071 soft, 0 hard; 2,718 pages prefetched/);
  // the starting pages are found by their lives, and the lines under each row say so
  const ms = r.model("side");
  const ps = r.startPage("side", ms.results.map((x) => x.life));
  assert.match(side, new RegExp(`data-page="${ps}"`));
  assert.equal(r.pageLine(ms.results[3].life, ps), "no faults back");
  assert.ok(r.pageCounts(ms.results[0].life, ps).hard >= 2);
  const ml = r.model("lunch");
  const pl = r.startPage("lunch", ml.results.map((x) => x.life));
  assert.equal(r.pageCounts(ml.results[1].life, pl).hard, 0);
  assert.ok(r.pageCounts(ml.results[2].life, pl).prefetch > 0);
});

test("the page map: every page in exactly one cell of one colour", () => {
  const res = r.runLunch("fifo", 0);
  const cls = r.pageClasses(res.life);
  const inner = r.gridInner(cls, 5);
  let area = 0;
  for (const [, d] of inner.matchAll(/d="([^"]*)"/g)) for (const [, w] of d.matchAll(/h(\d+)v1/g)) area += Number(w);
  assert.equal(area, 3640);
  // class counts: hard faults in the second run match the table's 2,718
  assert.equal([...cls].filter((c) => c >= 2).length, 2718);
});
