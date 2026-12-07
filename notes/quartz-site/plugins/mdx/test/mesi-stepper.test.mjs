// Checks the coherence stepper's model against an independent reference: a
// message-passing simulator written separately in Python
// (multiprocessors-cache-coherence-experiments/mesi_reference.py beside the
// note, which wrote the fixture), in which the directory and each cache react
// to one queued message at a time. Also checks closed-form message counts
// and the coherence invariants on random operation sequences.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const fixture = JSON.parse(readFileSync(new URL("./mesi-stepper.fixture.json", import.meta.url)));
const m = await load("components/mesi-stepper/model.ts");
const r = await load("components/mesi-stepper/render.ts");

const OPS = { l: "load", s: "store", e: "evict" };
const parse = (s) => s.match(/\d[lse]/g).map((t) => ({ core: Number(t[0]), op: OPS[t[1]] }));

test("every step matches the message-passing reference", () => {
  assert.ok(fixture.cases.length >= 100);
  for (const [k, c] of fixture.cases.entries()) {
    const mach = m.fresh(c.protocol, c.cores);
    parse(c.steps).forEach((s, i) => {
      const ev = m.canApply(mach, s.core, s.op) ? m.apply(mach, s.core, s.op) : { msgs: [] };
      const msgs = ev.msgs.map((x) => `${x.from}>${x.to}:${x.kind}`).sort();
      const got = [msgs, mach.state.join(""), mach.version, mach.memory, mach.owner, [...mach.sharers].sort((a, b) => a - b)];
      assert.deepEqual(got, c.steps_expect[i], `case ${k} (${c.protocol}, ${c.steps}) step ${i}`);
    });
    assert.deepEqual(mach.counts, c.counts, `case ${k} counts`);
  }
});

test("the reference cases reach every state of every protocol", () => {
  const seen = {};
  for (const c of fixture.cases) for (const s of c.steps_expect) for (const ch of s[1]) (seen[c.protocol] ??= new Set()).add(ch);
  for (const p of m.PROTOCOLS) assert.deepEqual([...seen[p]].sort(), [...m.statesOf(p)].sort(), p);
});

// Random sequences, seeded.
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
function randomSteps(seed, n, len) {
  const g = rng(seed);
  return Array.from({ length: len }, () => ({ core: Math.floor(g() * n), op: ["load", "load", "store", "evict"][Math.floor(g() * 4)] }));
}

test("coherence invariants hold after every step, and every load returns the latest store", () => {
  for (const p of m.PROTOCOLS) {
    for (let seed = 1; seed <= 300; seed++) {
      const n = 2 + (seed % 3);
      const mach = m.fresh(p, n);
      for (const s of randomSteps(seed, n, 40)) {
        if (!m.canApply(mach, s.core, s.op)) continue;
        const ev = m.apply(mach, s.core, s.op);
        assert.deepEqual(m.violations(mach), [], `${p} seed ${seed}`);
        if (s.op === "load") assert.equal(ev.version, mach.latest);
      }
    }
  }
});

test("closed forms: an upgrade with k other sharers sends 2 + 2k messages", () => {
  for (const p of ["MSI", "MESI", "MOESI"]) {
    for (let n = 2; n <= 4; n++) {
      const mach = m.run(p, n, Array.from({ length: n }, (_, c) => ({ core: c, op: "load" })));
      const ev = m.apply(mach, 0, "store");
      assert.equal(ev.kind, "upgrade");
      assert.equal(ev.msgs.length, 2 + 2 * (n - 1), `${p} n=${n}`);
      assert.deepEqual(ev.invalidated, Array.from({ length: n - 1 }, (_, i) => i + 1));
    }
  }
});

test("presets show the difference each protocol makes", () => {
  const counts = (key, p) => {
    const pr = m.PRESETS[key];
    return m.run(p, pr.cores, pr.script).counts;
  };
  // A private line: MSI needs a GetS and then an Upgrade for each first
  // load/store pair; with E the store is silent.
  assert.equal(counts("private", "MSI").messages, 4);
  assert.equal(counts("private", "MESI").messages, 2);
  // Producer and consumers: MESI writes back on every read of the Modified
  // line and serves the second reader from memory; MOESI keeps the dirty line
  // in O; MESIF serves the second reader from the F copy.
  const mesi = counts("producer", "MESI");
  const moesi = counts("producer", "MOESI");
  const mesif = counts("producer", "MESIF");
  assert.deepEqual([mesi.writebacks, moesi.writebacks, mesif.writebacks], [2, 0, 2]);
  assert.deepEqual([mesi.fromMemory, moesi.fromMemory, mesif.fromMemory], [3, 1, 1]);
  assert.deepEqual([mesi.fromCache, moesi.fromCache, mesif.fromCache], [2, 4, 4]);
  // Three sharers and a write: 2 invalidations, 6 messages for the upgrade.
  const up = m.run("MESI", 3, m.PRESETS.upgrade.script);
  assert.equal(up.trace.at(-1).msgs.length, 6);
});

test("a silent Shared eviction leaves a stale sharer that still receives an Inv", () => {
  const mach = m.run("MESI", 3, [
    { core: 0, op: "load" },
    { core: 1, op: "load" },
    { core: 1, op: "evict" },
  ]);
  assert.deepEqual([...mach.sharers].sort(), [0, 1]);
  const ev = m.apply(mach, 0, "store");
  assert.deepEqual(ev.invalidated, []);
  assert.deepEqual(ev.stale, [1]);
  assert.equal(ev.msgs.length, 4);
});

test("render: build-time markup has disabled controls, the preset's cores and every protocol row", () => {
  const html = r.render({ preset: "producer" });
  assert.match(html, /data-preset="producer"/);
  assert.equal((html.match(/data-part="core\d"/g) || []).length, 3);
  for (const p of m.PROTOCOLS) assert.match(html, new RegExp(`>${p}<`));
  assert.doesNotMatch(html, /<button(?![^>]*disabled)/);
  assert.match(r.render({ preset: "nope" }), /data-preset="upgrade"/);
});
