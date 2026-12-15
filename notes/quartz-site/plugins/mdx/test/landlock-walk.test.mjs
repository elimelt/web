// Checks the Landlock walk against Linux 6.18 itself: matrix.json beside the
// note holds what open(2) returned for read and write on four files under six
// rulesets (written by matrix.py), and results.jsonl the open+close costs
// (llbench.c, sweep.sh). Also checks the model against a second, independent
// implementation in the kernel's own form (one bitmask of layers per access
// right, the walk to / without stopping early) on random rulesets, the
// properties that stacking a layer never loosens and that layer order does not
// matter, and that every preset, file and access renders.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/landlock-walk/model.ts");
const r = await load("components/landlock-walk/render.ts");
const d = await load("components/landlock-walk/data.ts");
const exp = new URL("../../../../content/systems/security/lsm-and-landlock-experiments/", import.meta.url);
const matrix = JSON.parse(readFileSync(new URL("matrix.json", exp)));
const results = readFileSync(new URL("results.jsonl", exp), "utf8")
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));

test("data.ts holds the recorded scenarios and the medians of the cost runs", () => {
  assert.equal(d.KERNEL, matrix.kernel);
  assert.equal(d.ROOT, matrix.root);
  assert.deepEqual(matrix.rights, { execute: m.EXEC, write_file: m.WRITE, read_file: m.READ });
  assert.deepEqual(
    d.SCENARIOS,
    matrix.scenarios.map((s) => ({ name: s.name, layers: s.layers.map((l) => [l.handled, l.rules]), results: s.results })),
  );
  const groups = new Map();
  for (const x of results) {
    const k = `${x.depth} ${x.layers} ${x.rule}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(x.ns_per_open);
  }
  assert.equal(d.COST.length, groups.size);
  for (const [depth, layers, rule, ns, runs] of d.COST) {
    const v = groups.get(`${depth} ${layers} ${rule}`).sort((a, b) => a - b);
    assert.equal(runs, v.length);
    const med = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
    assert.equal(ns, Math.round(med * 10) / 10);
  }
  // The numbers the note quotes.
  const cost = (dd, l, p) => d.COST.find((c) => c[0] === dd && c[1] === l && c[2] === p)[3];
  assert.deepEqual([cost(64, 0, "root"), cost(64, 1, "leaf"), cost(64, 1, "root"), cost(64, 16, "root")], [2403.8, 2634.3, 4480.4, 4667.9]);
});

test("the model gives the kernel's answer for every recorded open and the recorded setup error", () => {
  let n = 0;
  for (const s of d.SCENARIOS) {
    const layers = m.scenarioLayers(s);
    if ("setup_error" in s.results) {
      const o = m.decide(layers, "a/f0", "read");
      assert.equal(o.kind, "setup");
      assert.equal(o.error.errno, "EINVAL");
      assert.match(s.results.setup_error, /Errno 22\] add_rule a$/);
      assert.equal(o.error.dir, "a");
      n++;
      continue;
    }
    for (const [k, want] of Object.entries(s.results)) {
      const [file, access] = k.split(":");
      const o = m.decide(layers, file, access);
      assert.equal(o.kind, "walk");
      assert.equal(o.errno, want, `${s.name} ${k}`);
      assert.deepEqual(m.recorded(layers, file, access), { errno: want });
      n++;
    }
  }
  assert.equal(n, 5 * 8 + 1);
});

// The kernel's form: layer_masks[access] is the set of layers that still
// forbid that access; every rule on the way clears its layer's bit for the
// rights it grants. Walks the whole chain, then checks the requested rights.
function reference(layers, file, access) {
  const req = m.ACCESS_BIT[access];
  for (let i = 0; i < layers.length; i++) {
    if (!layers[i].handled) return "ENOMSG";
    for (const dir of Object.keys(layers[i].rules)) if (layers[i].rules[dir] & ~layers[i].handled) return "EINVAL";
  }
  const masks = [0, 0, 0];
  for (let b = 0; b < 3; b++) for (let i = 0; i < layers.length; i++) if (layers[i].handled & (1 << b)) masks[b] |= 1 << i;
  const path = [];
  for (let k = file; k; ) {
    path.push(k);
    k = m.TREE.find((n) => n.key === k).parent;
  }
  for (const k of path) for (let i = 0; i < layers.length; i++) for (let b = 0; b < 3; b++) if ((layers[i].rules[k] ?? 0) & (1 << b)) masks[b] &= ~(1 << i);
  for (let b = 0; b < 3; b++) if (req & (1 << b) && masks[b]) return 13;
  return 0;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function randomLayer(rand, valid = true) {
  const handled = 1 + Math.floor(rand() * 7);
  const rules = {};
  for (const dir of m.DIRS) {
    if (rand() < 0.3) {
      const g = 1 + Math.floor(rand() * 7);
      const v = valid ? g & handled : g;
      if (v) rules[dir] = v;
    }
  }
  return { handled, rules };
}

const outcome = (o) => (o.kind === "setup" ? o.error.errno : o.errno);

test("the model agrees with an independent implementation on random rulesets", () => {
  const rand = rng(7);
  let denied = 0;
  let allowed = 0;
  for (let t = 0; t < 3000; t++) {
    const layers = Array.from({ length: 1 + Math.floor(rand() * 3) }, () => randomLayer(rand, rand() < 0.9));
    if (rand() < 0.03) layers[0].handled = 0;
    for (const file of m.FILES) {
      for (const access of ["read", "write", "execute"]) {
        const got = outcome(m.decide(layers, file, access));
        assert.equal(got, reference(layers, file, access), JSON.stringify({ layers, file, access }));
        if (got === 0) allowed++;
        if (got === 13) denied++;
      }
    }
  }
  assert.ok(allowed > 1000 && denied > 1000);
});

test("adding a layer never turns EACCES into allowed, and layer order does not matter", () => {
  const rand = rng(11);
  for (let t = 0; t < 2000; t++) {
    const layers = Array.from({ length: 1 + Math.floor(rand() * 2) }, () => randomLayer(rand));
    const extra = randomLayer(rand);
    for (const file of m.FILES) {
      for (const access of ["read", "write", "execute"]) {
        const base = m.decide(layers, file, access).errno;
        const more = m.decide([...layers, extra], file, access).errno;
        if (base === 13) assert.equal(more, 13);
        assert.equal(m.decide([extra, ...layers], file, access).errno, more);
        assert.equal(m.decide([...layers].reverse(), file, access).errno, base);
        assert.equal(m.decide([extra, ...[...layers].reverse()], file, access).errno, more);
      }
    }
  }
});

test("the walk starts at the file, climbs one parent at a time and stops as soon as every layer is satisfied", () => {
  const rand = rng(3);
  for (let t = 0; t < 500; t++) {
    const layers = Array.from({ length: 1 + Math.floor(rand() * 3) }, () => randomLayer(rand));
    for (const file of m.FILES) {
      const w = m.walk(layers, file, "read");
      if (w.unchecked) continue;
      const chain = m.chainOf(file);
      assert.equal(chain[0], file);
      assert.equal(chain[chain.length - 1], "/");
      w.steps.forEach((s, i) => assert.equal(s.key, chain[i]));
      const lastEmpty = w.steps[w.steps.length - 1].masks.every((x) => x === 0);
      assert.equal(lastEmpty, w.allowed);
      if (!w.allowed) assert.equal(w.steps.length, chain.length);
      for (const s of w.steps.slice(0, -1)) assert.ok(s.masks.some((x) => x !== 0));
    }
  }
  // The benchmark's walk: a rule on the leaf stops after the file and its directory; on / it climbs depth + 4 dentries.
  for (const depth of [1, 4, 16, 64]) {
    assert.equal(m.benchChecks(depth, "leaf"), 2);
    assert.equal(m.benchChecks(depth, "root"), depth + 4);
  }
});

test("every preset, file and access renders, with the kernel's answer for the presets and no em dash", () => {
  for (const p of m.PRESETS) {
    const html = r.render({ preset: p.key });
    assert.match(html, /^<figure class="nll"[\s\S]*<\/figure>$/);
    assert.ok(!html.includes("\u2014"));
    assert.ok(!html.includes("undefined"));
    assert.match(html, /, the same<\/span><\/p>/, p.key);
    const s = r.initialState({ preset: p.key });
    for (const file of m.FILES) {
      for (const access of r.ACCESSES) {
        r.render({ preset: p.key, file: file.split("/").pop(), access });
        const st = { ...s, file, access };
        const o = m.decide(st.layers, file, access);
        for (st.step = 0; st.step <= r.stepCount(o); st.step++) {
          const parts = [r.answer(st, o), r.narration(st, o), r.walkRows(st, o), r.stepLabel(o, st.step)].join("");
          assert.ok(!parts.includes("\u2014") && !parts.includes("undefined") && !parts.includes("NaN"), parts);
        }
      }
    }
  }
  // The S6 preset shows the failed add_rule and marks the offending rule's cells.
  const s6 = r.render({ preset: "s6" });
  assert.match(s6, /setup fails, EINVAL/);
  assert.match(s6, /landlock_add_rule failed with errno 22, the same/);
  assert.equal((s6.match(/nll-bad/g) ?? []).length, 3);
  // Props select the file and access; nonsense falls back to the preset.
  assert.match(r.render({ preset: "s2", file: "f1", access: "write" }), /Model: <b data-tone="pass">allowed \(0\)/);
  assert.equal(r.render({ preset: "zz", file: "nope", access: "fly" }), r.render({ preset: "s1" }));
  // The checked boxes match the preset's layers.
  const s4 = r.render({ preset: "s4" });
  // Layer 1 handles read with a read rule on a; layer 2 handles write with a write rule on y.
  assert.equal((s4.match(/<input[^>]* checked/g) ?? []).length, 4);
  for (const l of [1, 4, 16]) assert.equal((r.costRows(l).match(/<tr>/g) ?? []).length, 4);
});
