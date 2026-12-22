// Checks the lock throughput charts against the raw benchmark output: the
// summary the charts draw from must match medians recomputed here from
// lock_bench-results.csv, and the charts must draw exactly the recorded
// points. The last test pins the comparisons the note's prose makes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/lock-scaling/model.ts");
const r = await load("components/lock-scaling/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const csv = readFileSync(path.join(here, "../../../../content/systems/operating-systems/concurrency/lock_bench-results.csv"), "utf8")
  .split("\n")
  .filter((l) => l && !l.startsWith("#"));
const head = csv[0].split(",");
const rows = csv.slice(1).map((l) => Object.fromEntries(l.split(",").map((v, i) => [head[i], v])));

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};

test("the summary matches medians recomputed from the raw runs", () => {
  for (const [lock, points] of Object.entries(m.DATA)) {
    for (const p of points) {
      const runs = rows.filter((x) => x.lock === lock && +x.threads === p.threads);
      assert.equal(runs.length, p.runs);
      assert.ok(p.runs >= 5);
      const ops = runs.map((x) => +x.ops_per_sec);
      assert.ok(Math.abs(median(ops) - p.median) <= 1, `${lock} ${p.threads}`);
      assert.equal(Math.min(...ops), p.min);
      assert.equal(Math.max(...ops), p.max);
      const share = median(runs.map((x) => +x.min_thread_ops / (+x.total_ops / p.threads)));
      assert.ok(Math.abs(share - p.share) < 1e-4, `${lock} ${p.threads} share`);
    }
  }
});

test("every real lock kept the counter exact; only the racy counter lost updates", () => {
  for (const x of rows) {
    if (x.lock === "racy") continue;
    assert.equal(x.final_counter, x.total_ops, `${x.lock} ${x.threads}`);
  }
  for (const x of rows.filter((x) => x.lock === "racy" && +x.threads > 1)) {
    assert.ok(+x.final_counter < +x.total_ops);
  }
});

test("each chart draws one point per lock and thread count, whiskers only for throughput, and no controls", () => {
  assert.deepEqual(Object.keys(m.PRESETS).sort(), ["fairness", "throughput"]);
  for (const [key, p] of Object.entries(m.PRESETS)) {
    const html = r.render({ preset: key });
    const pts = p.locks.length * p.threads.length;
    assert.equal((html.match(/<circle /g) || []).length, pts, key);
    assert.equal((html.match(/ls-whisker/g) || []).length, p.metric === "throughput" ? pts : 0, key);
    assert.equal(/ls-over/.test(html), p.threads.at(-1) > m.CORES, key);
    // A legend entry per lock, and nothing to press.
    assert.equal((html.match(/<li>/g) || []).length, p.locks.length);
    assert.doesNotMatch(html, /<(button|input|select)\b|tabindex/);
    assert.doesNotMatch(html, /NaN|undefined|Infinity/);
    // Points sit inside the plot area, evenly spaced across thread counts.
    for (const [, cx, cy] of html.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)) {
      assert.ok(+cx >= r.M.left && +cx <= r.W - r.M.right);
      assert.ok(+cy >= r.M.top - 0.5 && +cy <= r.H - r.M.bottom + 0.5);
    }
    const { x, y } = r.scales(p);
    const gaps = p.threads.slice(1).map((t, i) => x(t) - x(p.threads[i]));
    for (const g of gaps) assert.ok(Math.abs(g - gaps[0]) < 1e-9, key);
    // Each series' polyline passes through the recorded medians (or shares).
    for (const lock of p.locks) {
      const poly = html.match(new RegExp(`<g class="ls-series ls-${lock}">[\\s\\S]*?<polyline points="([^"]+)"`))[1];
      const ys = poly.split(" ").map((xy) => +xy.split(",")[1]);
      p.threads.forEach((t, i) => {
        const q = m.point(lock, t);
        assert.ok(Math.abs(ys[i] - y(p.metric === "share" ? q.share : q.median)) < 0.06, `${key} ${lock} ${t}`);
      });
    }
  }
  // Every lock the prose compares is in one throughput chart, the lock-free increment included.
  for (const l of ["tas", "ttas", "ticket", "mcs", "mutex", "atomic"]) assert.ok(m.PRESETS.throughput.locks.includes(l), l);
  assert.match(r.render({ preset: "nope" }), /data-preset="throughput"/);
});

test("the comparisons the note states", () => {
  const med = (l, t) => m.point(l, t).median;
  // Every lock is several times slower with two threads than with one.
  for (const l of ["tas", "ttas", "ticket", "mcs", "mutex"]) assert.ok(med(l, 2) < med(l, 1) / 3, l);
  // The fair locks give every thread an equal share up to the core count; TAS does not.
  for (const t of [2, 3, 4]) {
    assert.ok(m.point("ticket", t).share > 0.98 && m.point("mcs", t).share > 0.98);
  }
  assert.ok(m.point("tas", 4).share < 0.8);
  // Past the cores, the FIFO spinlocks fall by more than 100x; the mutex does not fall.
  for (const l of ["ticket", "mcs"]) assert.ok(med(l, 6) < med(l, 4) / 100, l);
  assert.ok(med("mutex", 16) > med("mutex", 4) * 0.8);
  // The mutex beats every spinlock at 16 threads.
  for (const l of ["tas", "ttas", "ticket", "mcs"]) assert.ok(med("mutex", 16) > med(l, 16) * 4, l);
  // fetch_add beats the best lock at 4 threads by about 3x.
  assert.ok(med("atomic", 4) > 3 * Math.max(...["tas", "ttas", "ticket", "mcs", "mutex"].map((l) => med(l, 4))));
  // With 4 threads the racy counter lost most of its updates.
  assert.ok(m.point("racy", 4).lost > 0.7);
});

// Label layout at the font sizes style.scss sets, for desktop and inside
// fig-phone, where the chart is drawn at about half scale and the text is
// larger in viewBox units. Every label must stay inside the viewBox and keep
// 2 units clear of every other label.
function assertFits(svg, sizes, hidden, what) {
  const boxes = texts(svg, sizes, hidden);
  assert.ok(boxes.length > 0, `${what}: no labels found`);
  assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${what}: label outside the viewBox`);
  assert.deepEqual(overlaps(boxes, 2), [], `${what}: labels collide`);
}

test("tick labels and axis titles fit and do not collide on desktop and on phones", () => {
  for (const key of Object.keys(m.PRESETS)) {
    const svg = r.chart(key);
    assertFits(svg, { "ls-tick": 12, "ls-axis": 12.5, "ls-note": 11.5 }, [], `${key} desktop`);
    assertFits(svg, { "ls-tick": 20, "ls-axis": 20, "ls-note": 20 }, [], `${key} phone`);
  }
});
