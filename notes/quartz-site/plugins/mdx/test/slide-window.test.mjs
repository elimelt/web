// Checks the sliding-window figure against independent references: the
// Python brute force and sliding window in
// content/algorithms/practice/sliding-window-experiments/algos.py (answers and
// element touches, through figure_fixtures.json written by
// figure_reference.py), a cubic check-every-window brute force written here,
// and frame-by-frame invariants recomputed from the window's contents.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/slide-window/model.ts");
const r = await load("components/slide-window/render.ts");
const fixtures = JSON.parse(
  readFileSync(new URL("../../../../content/algorithms/practice/sliding-window-experiments/figure_fixtures.json", import.meta.url), "utf8"),
);

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const countsOf = (items, l, rr) => {
  const c = {};
  for (let i = l; i <= rr; i++) c[items[i]] = (c[items[i]] ?? 0) + 1;
  return c;
};
const covers = (items, l, rr, t) => {
  const c = countsOf(items, l, rr);
  const need = countsOf([...t], 0, t.length - 1);
  return Object.keys(need).every((x) => (c[x] ?? 0) >= need[x]);
};

/** Every window checked directly: O(n^3), shares no code with the model. */
function cubic(kind, items, k, t) {
  const n = items.length;
  if (kind === "window-max") {
    const out = [];
    for (let i = 0; i + k <= n; i++) out.push(Math.max(...items.slice(i, i + k)));
    return out;
  }
  let best = null;
  for (let i = 0; i < n; i++)
    for (let j = i; j < n; j++) {
      const len = j - i + 1;
      if (kind === "longest-unique") {
        if (new Set(items.slice(i, j + 1)).size === len && (best === null || len > best.len)) best = { len, l: i };
      } else if (covers(items, i, j, t) && (best === null || len < best.len)) best = { len, l: i };
    }
  return best;
}

function randomCase(seed) {
  const rand = rng(seed);
  const kinds = ["window-max", "longest-unique", "min-cover"];
  const kind = kinds[Math.floor(rand() * 3)];
  if (kind === "window-max") {
    const n = 1 + Math.floor(rand() * m.MAX_NUMS);
    const items = Array.from({ length: n }, () => Math.floor(rand() * 199) - 99);
    return { kind, items, k: 1 + Math.floor(rand() * n), t: "" };
  }
  const n = 1 + Math.floor(rand() * m.MAX_CHARS);
  const alpha = "abcdefgh".slice(0, 2 + Math.floor(rand() * 6));
  const items = Array.from({ length: n }, () => alpha[Math.floor(rand() * alpha.length)]);
  const t = Array.from({ length: 1 + Math.floor(rand() * m.MAX_T) }, () => alpha[Math.floor(rand() * alpha.length)]).join("");
  return { kind, items, k: 0, t };
}

/** Frame invariants, recomputed from the window's contents. */
function checkFrames(run) {
  const { kind, items, k, t, frames } = run;
  const n = items.length;
  assert.equal(frames[0].move, "start");
  let moves = 0;
  for (let s = 1; s < frames.length; s++) {
    const f = frames[s];
    const p = frames[s - 1];
    assert.ok(f.l >= p.l && f.r >= p.r, "pointers only move forward");
    assert.equal(f.l - p.l + (f.r - p.r) >= 1, true, "every frame moves a pointer");
    moves += 1;
    assert.ok(f.l <= f.r + 1);
    if (kind === "window-max") {
      assert.equal(f.r, s - 1);
      assert.equal(f.l, Math.max(0, f.r - k + 1));
      const expect = [];
      for (let j = f.l; j <= f.r; j++) {
        let later = -Infinity;
        for (let q = j + 1; q <= f.r; q++) later = Math.max(later, items[q]);
        if (items[j] > later) expect.push(j);
      }
      assert.deepEqual(f.deque, expect, "deque = indices greater than everything after them in the window");
      assert.equal(items[f.deque[0]], Math.max(...items.slice(f.l, f.r + 1)));
    } else {
      assert.deepEqual(f.counts, countsOf(items, f.l, f.r));
      if (kind === "longest-unique") assert.equal(f.valid, new Set(items.slice(f.l, f.r + 1)).size === f.r - f.l + 1);
      else {
        const need = countsOf([...t], 0, t.length - 1);
        const c = countsOf(items, f.l, f.r);
        const missing = Object.keys(need).reduce((a, x) => a + Math.max(0, need[x] - (c[x] ?? 0)), 0);
        assert.equal(f.missing, missing);
        assert.equal(f.valid, missing === 0);
      }
    }
    assert.ok(f.movesL + f.movesR <= 2 * n);
  }
  if (kind !== "window-max") assert.equal(moves, frames.at(-1).movesL + frames.at(-1).movesR);
}

test("random inputs: answers equal the cubic brute force, invariants hold frame by frame", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const c = randomCase(seed);
    const run = m.run(c.kind, c.items, c.k, c.t);
    checkFrames(run);
    const last = run.frames.at(-1);
    const ref = cubic(c.kind, c.items, c.k, c.t);
    if (c.kind === "window-max") assert.deepEqual(last.outputs, ref);
    else if (ref === null) assert.equal(last.best, null);
    else {
      assert.equal(last.best.r - last.best.l + 1, ref.len, `seed ${seed}`);
      assert.equal(last.best.l, ref.l, "leftmost optimal window");
    }
  }
});

test("matches the Python reference: answers, sliding moves and brute-force touches", () => {
  assert.equal(fixtures.length, 400);
  for (const fx of fixtures) {
    const parsed = m.parse(fx.kind, fx.seq, fx.param);
    assert.ok(parsed.ok, fx.seq);
    const run = m.run(fx.kind, parsed.items, parsed.k, parsed.t);
    const last = run.frames.at(-1);
    if (fx.kind === "window-max") {
      assert.deepEqual(last.outputs, fx.outputs);
      continue;
    }
    assert.equal(run.brute, fx.brute, `brute touches ${fx.kind} ${fx.seq} ${fx.param}`);
    assert.equal(last.movesL + last.movesR, fx.sliding, `sliding touches ${fx.seq}`);
    if (fx.kind === "longest-unique") assert.equal(last.best.r - last.best.l + 1, fx.best);
    else if (fx.best === null) assert.equal(last.best, null);
    else {
      assert.equal(last.best.r - last.best.l + 1, fx.best);
      assert.equal(last.best.l, fx.start);
    }
  }
});

test("presets give the answers stated in the note", () => {
  const max = m.presetRun("window-max").run;
  assert.deepEqual(max.frames.at(-1).outputs, [12, 12, 12, 8, 8, 9, 9, 9]);
  const uniq = m.presetRun("longest-unique").run.frames.at(-1).best;
  assert.deepEqual(uniq, { l: 2, r: 5 }); // "cbda", tied with "acbe" at [6, 9]
  const cover = m.presetRun("min-cover").run.frames.at(-1).best;
  assert.deepEqual(cover, { l: 9, r: 12 }); // "BANC"
});

test("parse rejects bad input with a message", () => {
  assert.equal(m.parse("window-max", "1, x", "1").ok, false);
  assert.equal(m.parse("window-max", "1, 2", "3").ok, false);
  assert.equal(m.parse("window-max", "1, −2, 3", "2").ok, true);
  assert.equal(m.parse("window-max", Array(13).fill("1").join(","), "2").ok, false);
  assert.equal(m.parse("longest-unique", "a".repeat(21), "").ok, false);
  assert.equal(m.parse("min-cover", "abc", "").ok, false);
  assert.equal(m.parse("min-cover", "abc", "abcdefg").ok, false);
});

test("validWindow matches a direct check, and the path follows the edge of the valid region", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const c = randomCase(seed);
    if (c.kind === "window-max") continue;
    const { items, t, kind } = c;
    const n = items.length;
    const valid = (l, rr) => (kind === "longest-unique" ? new Set(items.slice(l, rr + 1)).size === rr - l + 1 : covers(items, l, rr, t));
    for (let rr = 0; rr < n; rr++) for (let l = 0; l <= rr; l++) assert.equal(m.validWindow(kind, items, t, l, rr), valid(l, rr), `seed ${seed} [${l}, ${rr}]`);
    const run = m.run(kind, items, c.k, t);
    const steps = r.path(run);
    assert.equal(steps.length, run.frames.length - 1);
    assert.deepEqual(steps[0], { l: 0, r: 0 });
    for (let s = 1; s < steps.length; s++) {
      const dr = steps[s].r - steps[s - 1].r;
      const dl = steps[s].l - steps[s - 1].l;
      assert.ok((dr === 1 && dl === 0) || (dr === 0 && dl === 1), "each move goes one cell right or one cell up");
    }
    assert.ok(steps.length <= 2 * n);
    // Where the path leaves each column: the edge of the valid region.
    for (let rr = 0; rr < n; rr++) {
      const lastL = steps.filter((w) => w.r === rr).at(-1).l;
      if (kind === "longest-unique") {
        let lo = 0;
        while (!valid(lo, rr)) lo++;
        assert.equal(lastL, lo, `longest: column ${rr} ends at the lowest valid row`);
      } else {
        let hi = -1;
        for (let l = 0; l <= rr; l++) if (valid(l, rr)) hi = l;
        if (hi >= 0) assert.equal(lastL, hi + 1, `shortest: column ${rr} ends just above the highest valid row`);
        else assert.ok(lastL === 0 || !valid(lastL - 1, rr));
      }
    }
  }
});

test("deque lifetimes: one unbroken bar per index, matching the deque at every step", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const c = randomCase(seed);
    if (c.kind !== "window-max") continue;
    const run = m.run(c.kind, c.items, c.k, c.t);
    const lives = m.lifetimes(run);
    const n = c.items.length;
    assert.equal(lives.length, n);
    for (let rr = 0; rr < n; rr++) {
      const held = lives.filter((life) => life.from <= rr && rr <= life.to).map((life) => life.i);
      assert.deepEqual(held, run.frames[rr + 1].deque, `seed ${seed} step ${rr}`);
    }
    for (const life of lives) {
      assert.ok(life.from <= life.to);
      if (life.left === "front") assert.equal(life.to, life.i + c.k - 1, "an index expires the step after its last window");
      if (life.left === "stayed") assert.equal(life.to, n - 1);
    }
  }
});

test("brute-force cells: one per element visit, as counted by the Python harness", () => {
  for (const fx of fixtures) {
    if (fx.kind === "window-max") continue;
    const parsed = m.parse(fx.kind, fx.seq, fx.param);
    assert.equal(m.bruteCells(fx.kind, parsed.items, parsed.t).length, fx.brute);
  }
});

const count = (html, re) => (html.match(re) ?? []).length;

test("render window-max: one bar and one front dot per step, one maximum per window, inputs disabled", () => {
  const html = r.render({ preset: "window-max" });
  const { run } = m.presetRun("window-max");
  const n = run.items.length;
  assert.match(html, /<figure class="swin swin-dq" data-preset="window-max">/);
  assert.equal(count(html, /<rect class="swin-life"/g), n);
  assert.equal(count(html, /<circle class="swin-front"/g), n);
  assert.equal(count(html, /<text class="swin-out"/g), n - run.k + 1);
  assert.equal(count(html, /<rect class="swin-win"/g), n);
  assert.match(html, /<input type="text" name="seq"[^>]*disabled/);
  assert.match(html, /<input type="text" name="param"[^>]*disabled/);
  assert.doesNotMatch(html, /<button/, "no step controls");
  const outs = [...html.matchAll(/<text class="swin-out"[^>]*>([^<]+)</g)].map((x) => Number(x[1].replace("−", "-")));
  assert.deepEqual(outs, [12, 12, 12, 8, 8, 9, 9, 9]);
  assert.match(r.dequeStats(run), /10 pushes and 7 pops/);
});

test("render variable: two panels, every window drawn once, the path and the answers", () => {
  const html = r.render({ preset: "variable" });
  assert.match(html, /<figure class="swin swin-var" data-preset="variable">/);
  assert.equal(count(html, /<section class="swin-panel"/g), 2);
  for (const kind of ["longest-unique", "min-cover"]) {
    const { run } = m.presetRun(kind);
    const n = run.items.length;
    const section = html.slice(html.indexOf(`data-kind="${kind}"`));
    const panel = section.slice(0, section.indexOf("</section>"));
    assert.equal(count(panel, /<rect class="swin-cell/g), (n * (n + 1)) / 2);
    assert.equal(count(panel, /<circle class="swin-bf"/g), run.brute);
    assert.equal(count(panel, /<path class="swin-path" d="M/g), 1);
    const pts = panel.match(/<path class="swin-path" d="M([^"]+)"/)[1].split("L");
    assert.equal(pts.length, run.frames.length - 1);
    assert.match(panel, /<input type="text" name="seq"[^>]*disabled/);
    assert.match(panel, /data-part="cursor"[^>]*visibility="hidden"/);
  }
  assert.match(html, /“cbda”, \[2, 5\], length 4/);
  assert.match(html, /“BANC”, \[9, 12\], length 4/);
  assert.equal(count(html, /name="param"/g), 1, "only min-cover has t");
  assert.doesNotMatch(html, /<button/);
});

test("text: no NaN or undefined in any readout or stats line", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const c = randomCase(seed);
    const run = m.run(c.kind, c.items, c.k, c.t);
    if (c.kind === "window-max") {
      assert.ok(!/NaN|undefined|Infinity/.test(r.dequeChart(run) + r.dequeStats(run)));
      continue;
    }
    const n = c.items.length;
    const text = [r.windowGrid(run), r.gridStats(run), r.readout(run, null), r.readout(run, { l: 0, r: n - 1 }), r.readout(run, { l: n - 1, r: n - 1 })].join("");
    assert.ok(!/NaN|undefined|Infinity/.test(text), text);
  }
});
