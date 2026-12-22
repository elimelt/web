// Checks the cache-line ping-pong model against facts derived independently
// of it: closed-form transfer counts for all-writer schedules, a separate
// owner/sharers implementation for the reader case, the MESI single-writer
// invariant on random schedules, the recorded benchmark medians, and a
// closed form for the time estimate.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/line-ping-pong/model.ts");
const r = await load("components/line-ping-pong/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const results = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/performance/microbenchmarks/false_sharing_results.json"), "utf8"),
);

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const schedule = (seed, len, n = 4) => {
  const g = rng(seed);
  return Array.from({ length: len }, () => Math.floor(g() * n));
};
const writers = (n) => Array(n).fill("write");
const reader = (n) => ["write", ...Array(n - 1).fill("read")];

test("layout: stride 8 puts four counters in one line, stride 64 in four", () => {
  assert.equal(m.machine(m.PACKED, writers(4)).lines, 1);
  assert.equal(m.machine(m.PADDED, writers(4)).lines, 4);
  assert.equal(m.machine(m.PADDED, writers(2)).lines, 2);
  assert.deepEqual([0, 1, 2, 3].map((c) => m.lineOf(64, c)), [0, 1, 2, 3]);
  assert.deepEqual([0, 1, 2, 3].map((c) => m.lineOf(8, c)), [0, 0, 0, 0]);
});

test("packed writers: one transfer per change of writer, after the first write", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const s = schedule(seed, 1 + (seed % 40));
    const t = m.tally(m.run(m.PACKED, writers(4), s));
    // Closed form: the line is Modified in the last writer, so a write
    // transfers it exactly when the writer differs from the previous one.
    let changes = 0;
    for (let i = 1; i < s.length; i++) if (s[i] !== s[i - 1]) changes++;
    assert.equal(t.fromCore, changes, `seed ${seed}`);
    assert.equal(t.invalidations, changes);
    assert.equal(t.hits, s.length - 1 - changes);
  }
});

test("padded writers: only each core's first write misses, and nothing moves between cores", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const s = schedule(seed, 1 + (seed % 40));
    const t = m.tally(m.run(m.PADDED, writers(4), s));
    assert.equal(t.fromCore, 0);
    assert.equal(t.invalidations, 0);
    assert.equal(t.accesses - t.hits, new Set(s).size);
  }
});

test("reader case matches a separate owner/sharers implementation", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const s = schedule(seed, 1 + (seed % 50));
    // Reference: track the set of cores with a valid copy and whether core 0
    // (the only writer) holds it dirty.
    let valid = new Set();
    let dirty = false;
    let fromCore = 0;
    let inval = 0;
    for (const c of s) {
      if (c === 0) {
        inval += [...valid].filter((k) => k !== 0).length;
        valid = new Set([0]);
        dirty = true;
      } else if (!valid.has(c)) {
        if (dirty) fromCore++;
        dirty = false;
        valid.add(c);
      }
    }
    const t = m.tally(m.run(m.PACKED, reader(4), s));
    assert.equal(t.fromCore, fromCore, `seed ${seed}`);
    assert.equal(t.invalidations, inval, `seed ${seed}`);
    // Padded, a reader never touches the writer's line.
    assert.equal(m.tally(m.run(m.PADDED, reader(4), s)).fromCore, 0);
  }
});

test("MESI invariant: a Modified or Exclusive copy is the only valid copy", () => {
  for (const roles of [writers(4), reader(4), writers(2), reader(2)]) {
    for (const stride of [m.PACKED, m.PADDED]) {
      for (let seed = 1; seed <= 60; seed++) {
        const mach = m.machine(stride, roles);
        for (const c of schedule(seed, 60, roles.length)) {
          m.step(mach, c);
          for (let l = 0; l < mach.lines; l++) {
            const st = mach.state.map((row) => row[l]);
            const owners = st.filter((x) => x === "M" || x === "E").length;
            assert.ok(owners <= 1);
            if (owners === 1) assert.equal(st.filter((x) => x === "S").length, 0);
          }
        }
        mach.roles.forEach((role, c) =>
          assert.equal(mach.value[c], role === "write" ? mach.trace.filter((e) => e.core === c).length : 0),
        );
      }
    }
  }
});

test("both(): one order on both layouts, dropping cores beyond the thread count", () => {
  const s = [0, 3, 1, 2, 1, 0, 3];
  const run = m.both({ threads: 2, readers: false }, s);
  assert.deepEqual(run.schedule, [0, 1, 1, 0]);
  assert.equal(run.packed.trace.length, 4);
  assert.equal(run.padded.trace.length, 4);
  assert.deepEqual(run.packed.trace.map((e) => e.core), run.padded.trace.map((e) => e.core));
  assert.deepEqual(m.both({ threads: 4, readers: true }, s).packed.roles, reader(4));
});

test("measured constants are the medians recorded in false_sharing_results.json", () => {
  for (const [pair, v] of Object.entries(m.HANDOFF)) assert.equal(v, results.pingpong_ns_one_way[pair].median, pair);
  assert.equal(Object.keys(m.HANDOFF).length, Object.keys(results.pingpong_ns_one_way).length);
  for (const t of [2, 4]) {
    assert.equal(m.ATOMIC[t].packed, results.sweep[`atomic/${t}/8`].wall.median);
    assert.equal(m.ATOMIC[t].padded, results.sweep[`atomic/${t}/64`].wall.median);
    for (const [layout, stride] of [["packed", 8], ["padded", 64]]) {
      assert.equal(m.READER[t][layout].writer, results.sweep[`reader/${t}/${stride}`].thread0.median);
      assert.equal(m.READER[t][layout].readers, results.sweep[`reader/${t}/${stride}`].others.median);
    }
  }
});

test("estimate: closed form for all-writer schedules", () => {
  const local = 6;
  for (let seed = 1; seed <= 200; seed++) {
    const n = seed % 2 ? 4 : 2;
    const s = schedule(seed, 2 + (seed % 30), n);
    // Packed: the first write comes from memory and is not counted; every
    // later write costs the handoff from the previous writer, or `local`.
    let cost = 0;
    for (let i = 1; i < s.length; i++) {
      const [a, b] = [Math.min(s[i - 1], s[i]), Math.max(s[i - 1], s[i])];
      cost += s[i] === s[i - 1] ? local : results.pingpong_ns_one_way[`${a}-${b}`].median;
    }
    const e = m.estimate(m.run(m.PACKED, writers(n), s), local);
    assert.ok(Math.abs(e.perThread - (cost / (s.length - 1)) * n) < 1e-9, `seed ${seed}`);
    assert.equal(e.counted, s.length - 1);
    // Padded: every counted increment is local.
    const p = m.estimate(m.run(m.PADDED, writers(n), s), local);
    if (s.length > new Set(s).size) assert.equal(p.perThread, local);
    else assert.equal(p, null);
  }
  assert.equal(m.estimate(m.run(m.PACKED, reader(4), [0, 1]), local), null);
  // Strict alternation of two cores: twice one handoff.
  const alt = m.estimate(m.run(m.PACKED, writers(2), [0, 1, 0, 1, 0]), local);
  assert.equal(alt.perThread, 2 * m.HANDOFF["0-1"]);
});

const count = (html, re) => (html.match(re) ?? []).length;

test("render: a finished figure with one row per core and one chip per access", () => {
  for (const [props, n, roles] of [
    [{}, 4, "writes"],
    [{ threads: 2 }, 2, "writes"],
    [{ threads: 4, readers: true }, 4, "reads"],
  ]) {
    const html = r.render(props);
    const seq = m.both(m.parseConfig(props.threads ?? 4, props.readers), m.START).schedule;
    assert.equal(count(html, /<tr class="lp-c\d">/g), n);
    assert.equal(count(html, /<li class="lp-ac /g), seq.length);
    assert.match(html, new RegExp(`data-seq="${seq.join(",")}"`));
    assert.ok(html.includes(`<span>${roles}</span>`));
    // Every control is rendered disabled.
    const controls = count(html, /<(button|input)\b/g);
    assert.equal(count(html, /<(button|input)\b[^>]*\bdisabled\b/g), controls);
    assert.equal(controls, n + 2 + 4);
    assert.doesNotMatch(html, /NaN|undefined/);
  }
  assert.match(r.render({ readers: true }), /Measured, readers/);
  assert.match(r.render({}), /Estimate, ns per increment per thread/);
});

test("two figures on one page share no ids, and each keeps its radios in its own form", () => {
  const html = r.render({}) + r.render({ threads: 2 });
  assert.doesNotMatch(html, /\sid=/);
  const forms = html.split("<form").slice(1);
  assert.equal(forms.length, 2);
  for (const f of forms) assert.equal(count(f.split("</form>")[0], /type="radio"/g), 4);
});
