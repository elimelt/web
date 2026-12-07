// Checks the TSO explorer's operational machines against references built
// independently of them:
//  - SC: brute-force enumeration of every program-order-preserving
//    interleaving, each instruction acting atomically on one memory;
//  - an axiomatic checker in the style of herd (Alglave, Maranget and
//    Tautschnig, "Herding Cats", TOPLAS 2014): enumerate reads-from and
//    coherence candidates and keep those where po-loc ∪ com is acyclic and
//    ppo ∪ fences ∪ rfe ∪ co ∪ fr is acyclic, with ppo = po for SC, po minus
//    write-read pairs for TSO, and additionally minus write-write pairs to
//    different locations for PSO;
//  - the published x86 verdicts (Intel SDM examples as formalized in
//    x86-TSO, Owens, Sarkar and Sewell 2009; Sewell et al. CACM 2010);
//  - the outcomes measured on real x86 hardware, which must all be TSO-allowed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/tso-explorer/model.ts");
const r = await load("components/tso-explorer/render.ts");
const d = await load("components/tso-explorer/data.ts");

const keys = (e) => [...e.outcomes.keys()].sort();
const outcomeString = (t, regs, mem) =>
  t.observe.map((o) => ("reg" in o ? `${o.reg}=${regs[o.reg]}` : `${o.loc}=${mem[o.loc]}`)).join(" ");

// ---- SC by brute-force interleaving ---------------------------------------
function scBrute(t) {
  const out = new Set();
  const n = t.threads.map((th) => th.length);
  const go = (pc, mem, regs) => {
    if (pc.every((p, i) => p === n[i])) return void out.add(outcomeString(t, regs, mem));
    for (let i = 0; i < n.length; i++) {
      if (pc[i] === n[i]) continue;
      const ins = t.threads[i][pc[i]];
      const mem2 = { ...mem }, regs2 = { ...regs };
      if (ins.k === "W") mem2[ins.loc] = ins.val;
      if (ins.k === "R") regs2[ins.reg] = mem[ins.loc] ?? 0;
      const pc2 = [...pc];
      pc2[i]++;
      go(pc2, mem2, regs2);
    }
  };
  go(n.map(() => 0), {}, {});
  return [...out].sort();
}

// ---- axiomatic checker ----------------------------------------------------
function permutations(a) {
  if (a.length <= 1) return [a];
  return a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
}
function acyclic(nodes, edges) {
  const adj = new Map(nodes.map((x) => [x, []]));
  for (const [a, b] of edges) adj.get(a).push(b);
  const color = new Map();
  const dfs = (u) => {
    color.set(u, 1);
    for (const v of adj.get(u)) {
      if (color.get(v) === 1) return false;
      if (!color.get(v) && !dfs(v)) return false;
    }
    color.set(u, 2);
    return true;
  };
  return nodes.every((u) => color.get(u) || dfs(u));
}
function axiomatic(t, model) {
  // Events: memory accesses with thread, index in program order; fences recorded by position.
  const ev = [];
  t.threads.forEach((th, ti) => th.forEach((ins, i) => ins.k !== "F" && ev.push({ id: ev.length, t: ti, i, ...ins })));
  const writes = ev.filter((e) => e.k === "W");
  const reads = ev.filter((e) => e.k === "R");
  const locs = [...new Set(ev.map((e) => e.loc))];
  const fenceBetween = (a, b) => t.threads[a.t].slice(a.i + 1, b.i).some((x) => x.k === "F");
  const po = [];
  for (const a of ev) for (const b of ev) if (a.t === b.t && a.i < b.i) po.push([a, b]);
  const ppo = po.filter(([a, b]) => {
    if (model === "sc") return true;
    if (a.k === "W" && b.k === "R") return fenceBetween(a, b);
    if (model === "pso" && a.k === "W" && b.k === "W" && a.loc !== b.loc) return fenceBetween(a, b);
    return true;
  });
  const out = new Set();
  const rfChoices = reads.map((rd) => [null, ...writes.filter((w) => w.loc === rd.loc)]);
  const coChoices = locs.map((l) => permutations(writes.filter((w) => w.loc === l)));
  const product = (lists) => lists.reduce((acc, l) => acc.flatMap((p) => l.map((x) => [...p, x])), [[]]);
  for (const rf of product(rfChoices))
    for (const cos of product(coChoices)) {
      const rfE = [], coE = [], frE = [];
      const coIndex = new Map();
      cos.forEach((order) => order.forEach((w, k) => coIndex.set(w.id, k)));
      for (const order of cos) for (let a = 0; a < order.length; a++) for (let b = a + 1; b < order.length; b++) coE.push([order[a], order[b]]);
      reads.forEach((rd, k) => {
        const w = rf[k];
        if (w) rfE.push([w, rd]);
        // fr: the read precedes every write co-after its source (all writes to the loc if it read init).
        for (const w2 of writes)
          if (w2.loc === rd.loc && (w === null || coIndex.get(w2.id) > coIndex.get(w.id))) frE.push([rd, w2]);
      });
      const ids = ev.map((e) => e.id);
      const E = (rel) => rel.map(([a, b]) => [a.id, b.id]);
      const poLoc = po.filter(([a, b]) => a.loc === b.loc);
      if (!acyclic(ids, E([...poLoc, ...rfE, ...coE, ...frE]))) continue;
      const rfe = model === "sc" ? rfE : rfE.filter(([w, rd]) => w.t !== rd.t);
      if (!acyclic(ids, E([...ppo, ...rfe, ...coE, ...frE]))) continue;
      const regs = {}, mem = {};
      reads.forEach((rd, k) => (regs[rd.reg] = rf[k] ? rf[k].val : 0));
      for (const order of cos) if (order.length) mem[order[0].loc] = order[order.length - 1].val;
      out.add(outcomeString(t, regs, mem));
    }
  return [...out].sort();
}

test("SC: the machine's outcomes equal brute-force interleaving", () => {
  for (const t of m.TESTS) assert.deepEqual(keys(m.enumerate(t, "sc")), scBrute(t), t.id);
});

test("SC, TSO and PSO: the operational machines agree with the axiomatic checker", () => {
  for (const t of m.TESTS)
    for (const model of ["sc", "tso", "pso"])
      assert.deepEqual(keys(m.enumerate(t, model)), axiomatic(t, model), `${t.id} ${model}`);
});

test("x86-TSO verdicts match the published ones for each test", () => {
  // allowed = true means the test's relaxed (non-SC) outcome is observable.
  const published = { sb: true, "sb-mfence": false, mp: false, lb: false, iriw: false, "2+2w": false };
  for (const t of m.TESTS) {
    const tso = m.enumerate(t, "tso").outcomes;
    assert.equal(tso.has(t.relaxed), published[t.id], t.id);
    assert.equal(m.enumerate(t, "sc").outcomes.has(t.relaxed), false, `${t.id}: SC forbids the relaxed outcome`);
  }
  // Full sets for the two-register tests.
  assert.deepEqual(keys(m.enumerate(m.testById("sb"), "tso")), ["r0=0 r1=0", "r0=0 r1=1", "r0=1 r1=0", "r0=1 r1=1"]);
  assert.deepEqual(keys(m.enumerate(m.testById("mp"), "tso")), ["r0=0 r1=0", "r0=0 r1=1", "r0=1 r1=1"]);
  assert.deepEqual(keys(m.enumerate(m.testById("lb"), "tso")), ["r0=0 r1=0", "r0=0 r1=1", "r0=1 r1=0"]);
  assert.deepEqual(keys(m.enumerate(m.testById("2+2w"), "tso")), ["x=1 y=2", "x=2 y=1", "x=2 y=2"]);
  assert.equal(m.enumerate(m.testById("iriw"), "tso").outcomes.size, 15);
  // PSO additionally reorders stores to different locations.
  assert.equal(m.enumerate(m.testById("mp"), "pso").outcomes.has("r0=1 r1=0"), true);
  assert.equal(m.enumerate(m.testById("2+2w"), "pso").outcomes.has("x=1 y=1"), true);
});

test("SC ⊆ TSO ⊆ PSO for every test", () => {
  for (const t of m.TESTS) {
    const [sc, tso, pso] = ["sc", "tso", "pso"].map((x) => m.enumerate(t, x).outcomes);
    for (const o of sc.keys()) assert.ok(tso.has(o), `${t.id}: ${o} in TSO`);
    for (const o of tso.keys()) assert.ok(pso.has(o), `${t.id}: ${o} in PSO`);
  }
});

test("every witness replays to its outcome, and enabled actions are respected", () => {
  for (const t of m.TESTS)
    for (const model of ["sc", "tso", "pso"])
      for (const [o, p] of m.enumerate(t, model).outcomes) {
        const s = m.replay(t, model, p);
        assert.ok(m.isFinal(t, s));
        assert.equal(m.outcomeOf(t, s), o);
      }
  const sbf = m.testById("sb-mfence");
  let s = m.apply(sbf, "tso", m.initial(sbf), { k: "exec", t: 0 });
  assert.equal(m.canExec(sbf, "tso", s, 0), false, "mfence waits for a non-empty buffer");
  assert.throws(() => m.apply(sbf, "tso", s, { k: "exec", t: 0 }));
  s = m.apply(sbf, "tso", s, { k: "drain", t: 0, i: 0 });
  assert.equal(m.canExec(sbf, "tso", s, 0), true);
  // A load forwards from its own buffer.
  const sb = m.testById("sb");
  assert.equal(m.readValue(m.apply(sb, "tso", m.initial(sb), { k: "exec", t: 0 }), 0, "x"), 1);
});

test("measured counts: summary matches the data file, and every observed outcome is TSO-allowed", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const summary = JSON.parse(
    readFileSync(path.join(here, "../../../../content/systems/operating-systems/concurrency/memory-ordering-experiments/summary.json"), "utf8"),
  );
  for (const t of m.TESTS) {
    const meas = d.MEASURED[t.id];
    assert.ok(meas, `${t.id} has measurements`);
    assert.deepEqual(meas, summary.figure[t.id]);
    const total = Object.values(meas.counts).reduce((a, b) => a + b, 0);
    assert.equal(total, meas.total);
    const tso = m.enumerate(t, "tso").outcomes;
    for (const [o, n] of Object.entries(meas.counts)) if (n > 0) assert.ok(tso.has(o), `${t.id}: observed ${o} must be TSO-allowed`);
  }
  assert.ok(d.MEASURED.sb.counts["r0=0 r1=0"] > 0, "SB's relaxed outcome was observed");
});

test("render: build-time figure is complete and disabled, for every preset", () => {
  for (const t of m.TESTS)
    for (const model of ["sc", "tso", "pso"]) {
      const html = r.render({ test: t.id, model });
      assert.match(html, /<figure class="tx"/);
      assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), `${t.id} ${model}: all buttons disabled`);
      assert.match(html, /data-part="outcomes"/);
      const rows = new Set([...r.allowed(t, "pso").outcomes.keys(), t.relaxed]);
      assert.equal((html.match(/<tr /g) ?? []).length, rows.size);
      assert.match(html, new RegExp(`class="tx-relaxed[^"]*"><th scope="row">`));
    }
  assert.match(r.render({ test: "nope" }), /data-test="sb"/);
});
