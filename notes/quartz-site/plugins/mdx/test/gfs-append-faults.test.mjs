// Checks the GFS append and write figure against a separate Python
// implementation of the same model (gfs-experiments/append_faults_model.py)
// at every single failure point for three operation sets, and against the
// paper's guarantees on random failure schedules: every acknowledged record
// append is present, whole, at the same offset on every replica, and every
// region labelled defined is identical byte for byte on all replicas.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/gfs-append-faults/model.ts");
const r = await load("components/gfs-append-faults/render.ts");
const fx = JSON.parse(readFileSync(new URL("./gfs-append-faults.fixture.json", import.meta.url)));

const OPSETS = {
  append: m.PRESETS.append.ops,
  write: m.PRESETS.write.ops,
  "two-appends": m.PRESETS.append.ops.slice(0, 2),
};

function summary(ops, run) {
  const results = run.results.map((x) => `${x.op}:${x.status}${x.status === "ok" ? `@${x.offset}` : ""}`).join(" ");
  const regions = m.regions(m.cellStates(ops, run)).map((g) => `${g.state}[${g.start},${g.end})`).join(" ");
  const reads = run.cells.map((c) => m.readerView(ops, c).map((v) => v.item + (v.dup ? "(dup)" : "") + (v.partial ? "(part)" : "")).join(" "));
  const enc = run.cells.map((row) => row.map((c) => (c.kind === "empty" ? "." : c.kind === "pad" ? "p" : `${c.op}.${c.attempt}.${c.part}`)).join(",")).join("|");
  return { results, regions, reads, cells: createHash("sha256").update(enc).digest("hex").slice(0, 16) };
}

test("every single failure point agrees with the Python implementation", () => {
  assert.equal(fx.cases.length, 3 * 64 * 4);
  for (const c of fx.cases) {
    const ops = OPSETS[c.set];
    const got = summary(ops, m.simulate(ops, [{ replica: c.replica, at: c.at, count: c.count }]));
    assert.deepEqual(got, { results: c.results, regions: c.regions, reads: c.reads, cells: c.cells }, `${c.set} ${m.REPLICAS[c.replica]}@${c.at} x${c.count}`);
  }
});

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

test("3,000 random failure schedules keep the paper's guarantees", () => {
  const R = rng(2003);
  for (let trial = 0; trial < 3000; trial++) {
    const ops = [];
    const n = 2 + Math.floor(R() * 5);
    // Half the schedules are record appends only, where the guarantee applies; the rest mix in writes.
    const appendsOnly = trial % 2 === 0;
    for (let i = 0; i < n; i++) {
      const client = i % 2;
      if (appendsOnly || R() < 0.7) ops.push({ id: `r${i}`, client, kind: "append", size: 1 + Math.floor(R() * 16) });
      else {
        const size = 1 + Math.floor(R() * 24);
        ops.push({ id: `w${i}`, client, kind: "write", size, offset: Math.floor(R() * (64 - size)) });
      }
    }
    const faults = Array.from({ length: Math.floor(R() * 5) }, () => ({ replica: Math.floor(R() * 3), at: Math.floor(R() * 64), count: 1 + Math.floor(R() * 3) }));
    const run = m.simulate(ops, faults);
    const size = new Map(ops.map((o) => [o.id, o.size]));
    // Every acknowledged append: whole, at its offset, on every replica, and in a defined region.
    const states = m.cellStates(ops, run);
    for (const res of appendsOnly ? run.results : []) {
      if (res.kind !== "append" || res.status !== "ok") continue;
      for (let j = 0; j < size.get(res.op); j++) {
        for (const cells of run.cells) {
          const c = cells[res.offset + j];
          assert.ok(c.kind === "data" && c.op === res.op && c.part === j, `trial ${trial}: ${res.op} at ${res.offset}`);
        }
        assert.equal(states[res.offset + j], "defined");
      }
    }
    // Defined and undefined (consistent) regions are identical on every replica.
    states.forEach((s, i) => {
      if (s === "defined" || s === "undefined" || s === "padding") {
        const k = JSON.stringify(run.cells[0][i]);
        assert.ok(run.cells.every((c) => JSON.stringify(c[i]) === k), `trial ${trial}: MiB ${i} is ${s}`);
      }
    });
    // Every operation ends acknowledged, failed after three attempts, or sent to the next chunk.
    assert.equal(run.results.length, ops.length);
  }
});

test("a failed append leaves a duplicate on the replicas that applied it and an inconsistent region", () => {
  const run = m.simulate(m.PRESETS.append.ops, m.PRESETS.append.faults);
  assert.deepEqual(run.cells.map((c) => m.readerView(m.PRESETS.append.ops, c).map((v) => v.item).join(" ")), ["r1 r2 r3 r2", "r1 r2 r3 r2", "r1 r3 r2"]);
  assert.equal(m.regions(m.cellStates(m.PRESETS.append.ops, run)).map((g) => g.state).join(" "), "defined inconsistent defined padding");
});

test("render returns the finished figure with controls disabled, for both presets", () => {
  for (const preset of ["append", "write"]) {
    const html = r.render({ preset });
    assert.match(html, /^<figure class="gfs-append-faults"/);
    assert.ok(!/<(button|input|select)(?![^>]*disabled)[^>]*>/.test(html), "every control is disabled at build time");
    assert.ok(!/tabindex="0"/.test(html));
  }
  assert.match(r.render({ preset: "write" }), /consistent but undefined/);
});
