// Checks the sliding-window stepper against independent references: the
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

const strip = (html) => html.replace(/<[^>]+>/g, "");

test("text fits its reserved height: narration and state stay short on every frame", () => {
  let longest = 0;
  let longestState = 0;
  const check = (run) => {
    for (let s = 0; s < run.frames.length; s++) {
      const text = strip(r.narration(run, s));
      longest = Math.max(longest, text.length);
      for (const html of [r.track(run, s), r.state(run, s), r.narration(run, s), r.stats(run, s)]) {
        assert.ok(!/NaN|undefined|null|Infinity/.test(strip(html)), html);
      }
      for (const line of r.state(run, s).split('<div class="swin-line">').slice(1)) longestState = Math.max(longestState, strip(line).length);
    }
  };
  for (const p of m.PRESETS) check(m.presetRun(p.id).run);
  for (let seed = 1; seed <= 400; seed++) {
    const c = randomCase(seed);
    check(m.run(c.kind, c.items, c.k, c.t));
  }
  // Worst cases: a strictly decreasing run (every index stays in the deque),
  // then one large value that pops them all.
  check(m.run("window-max", [-99, -98, -97, -96, -95, -94, -93, -92, -91, -90, -89, 99], 12, ""));
  check(m.run("window-max", [99, 98, 97, 96, 95, 94, 93, 92, 91, 90, 89, 99], 11, ""));
  // At about 48 characters a line on a 380px phone, 6 reserved lines hold 288 characters.
  assert.ok(longest <= 288, `longest narration ${longest}`);
  assert.ok(longestState <= 96, `longest state line ${longestState}`);
});

test("render: build-time markup is complete and its controls disabled", () => {
  for (const p of m.PRESETS) {
    const html = r.render({ preset: p.id });
    assert.match(html, /<figure class="swin" data-preset="/);
    for (const name of ["first", "prev", "play", "next", "last", "reset"]) assert.match(html, new RegExp(`<button type="button" name="${name}"[^>]*disabled`));
    assert.match(html, /<input type="text" name="seq"[^>]*disabled/);
    assert.match(html, /<output name="step">0 \//);
    for (const part of ["track", "state", "narration", "stats", "error"]) assert.match(html, new RegExp(`data-part="${part}"`));
  }
  assert.ok(!r.render({ preset: "longest-unique" }).includes('name="param"'));
});

test("stats: brute-force visits and the 2n bound", () => {
  const { run } = m.presetRun("min-cover");
  const n = run.items.length;
  const last = run.frames.length - 1;
  assert.match(r.stats(run, last), new RegExp(`at most 2n = ${2 * n}`));
  const wm = m.presetRun("window-max").run;
  assert.equal(wm.brute, 3 * (10 - 3 + 1));
});
