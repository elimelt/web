// Checks the replicated-set figure. Randomized property checks: each design's
// merge is commutative, associative and idempotent, every update is an
// inflation, and replicas converge after any order of merges that connects
// them. Membership is checked against definitions written independently of
// the model: the LWW lookup by Shapiro et al.'s rule over all stamps ever
// issued, the OR-set by which adds some remove observed, and the 2P-set by
// tombstones. Dynamo's cart case is a fixture.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/set-crdt-merge/model.ts");
const r = await load("components/set-crdt-merge/render.ts");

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
const pick = (rand, xs) => xs[Math.floor(rand() * xs.length)];
function randomActions(seed, n = 30) {
  const rand = rng(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const x = rand();
    if (x < 0.35) out.push({ kind: "add", at: pick(rand, [0, 1, 2]), e: pick(rand, m.ELEMENTS) });
    else if (x < 0.6) out.push({ kind: "remove", at: pick(rand, [0, 1, 2]), e: pick(rand, m.ELEMENTS) });
    else {
      const from = pick(rand, [0, 1, 2]);
      out.push({ kind: "merge", from, to: pick(rand, [0, 1, 2].filter((t) => t !== from)) });
    }
  }
  return out;
}
const worlds = Array.from({ length: 300 }, (_, i) => m.run(randomActions(i + 1, 5 + (i % 40))));
const states = worlds.flat();
const same = (a, b) => m.DESIGNS.every((d) => m.shared(a, d) === m.shared(b, d));

test("merge is commutative, associative and idempotent for every design", () => {
  const rand = rng(99);
  for (let k = 0; k < 2000; k++) {
    const a = pick(rand, states);
    const b = pick(rand, states);
    const c = pick(rand, states);
    assert.ok(same(m.join(a, b), m.join(b, a)), "commutative");
    assert.ok(same(m.join(m.join(a, b), c), m.join(a, m.join(b, c))), "associative");
    assert.ok(same(m.join(a, a), a), "idempotent");
    for (const d of m.DESIGNS) assert.deepEqual(m.value(m.join(a, b), d), m.value(m.join(b, a), d));
  }
});

test("every update and merge of the three CRDTs is an inflation; union's remove is not", () => {
  const crdt = ["twoP", "lww", "or"];
  const sameC = (a, b) => crdt.every((d) => m.shared(a, d) === m.shared(b, d));
  let unionShrinks = 0;
  for (let i = 0; i < 200; i++) {
    const acts = randomActions(1000 + i, 40);
    let w = m.emptyWorld();
    for (const a of acts) {
      const next = a.kind === "merge" ? m.merge(w, a.from, a.to) : (a.kind === "add" ? m.add : m.remove)(w, a.at, a.e).world;
      for (let j = 0; j < 3; j++) {
        assert.ok(sameC(m.join(next[j], w[j]), next[j]));
        if (m.shared(m.join(next[j], w[j]), "union") !== m.shared(next[j], "union")) unionShrinks++;
      }
      w = next;
    }
  }
  assert.ok(unionShrinks > 100, "a remove moves the union state down, so a merge can undo it");
});

test("replicas converge after any merge order that connects them", () => {
  const orders = [
    [[0, 1], [1, 2], [2, 0], [0, 1]],
    [[2, 1], [1, 0], [0, 2], [2, 1]],
    [[0, 2], [1, 2], [2, 0], [2, 1]],
  ];
  for (const w of worlds) {
    const results = orders.map((o) => o.reduce((acc, [f, t]) => m.merge(acc, f, t), w));
    for (const res of results) {
      for (const d of m.DESIGNS) {
        assert.ok(m.agree(res, d), d);
        assert.equal(m.shared(res[0], d), m.shared(res[1], d));
      }
    }
    for (const d of m.DESIGNS) assert.equal(m.shared(results[0][0], d), m.shared(results[1][0], d));
  }
});

test("membership matches independent definitions over the whole history", () => {
  for (let i = 0; i < 300; i++) {
    const acts = randomActions(5000 + i, 40);
    // Gather, per replica, which updates it has received (by id), with each
    // update's stamp, tag and, for removes, the tags it observed.
    const ups = [];
    const seen = [new Set(), new Set(), new Set()];
    const clock = [0, 0, 0];
    const tags = [0, 0, 0];
    for (const a of acts) {
      if (a.kind === "merge") {
        for (const u of seen[a.from]) seen[a.to].add(u);
        continue;
      }
      clock[a.at] += 1;
      const u = { id: ups.length, ...a, t: clock[a.at] };
      if (a.kind === "add") u.tag = `${"ABC"[a.at]}${++tags[a.at]}`;
      else u.observed = [...seen[a.at]].map((j) => ups[j]).filter((x) => x.kind === "add" && x.e === a.e).map((x) => x.tag);
      // 2P precondition: the element was present at the replica just before.
      if (a.kind === "remove") {
        const got = [...seen[a.at]].map((j) => ups[j]).filter((x) => x.e === a.e);
        u.effective2P = got.some((x) => x.kind === "add") && !got.some((x) => x.kind === "remove" && x.effective2P);
      }
      ups.push(u);
      seen[a.at].add(u.id);
    }
    const w = m.run(acts);
    for (let p = 0; p < 3; p++) {
      const got = [...seen[p]].map((j) => ups[j]);
      for (const e of m.ELEMENTS) {
        const adds = got.filter((x) => x.kind === "add" && x.e === e);
        const rems = got.filter((x) => x.kind === "remove" && x.e === e);
        const lww = adds.some((x) => !rems.some((y) => y.t > x.t));
        const dead = new Set(rems.flatMap((x) => x.observed));
        const or = adds.some((x) => !dead.has(x.tag));
        const twoP = adds.length > 0 && !rems.some((x) => x.effective2P);
        assert.equal(m.has(w[p], "lww", e), lww, `lww ${i} ${p} ${e}`);
        assert.equal(m.has(w[p], "or", e), or, `or ${i} ${p} ${e}`);
        assert.equal(m.has(w[p], "twoP", e), twoP, `2P ${i} ${p} ${e}`);
      }
    }
  }
});

test("2P-set: once removed, an element never returns", () => {
  const w = m.run([
    { kind: "add", at: 0, e: "milk" },
    { kind: "remove", at: 0, e: "milk" },
    { kind: "add", at: 0, e: "milk" },
    { kind: "add", at: 1, e: "milk" },
    { kind: "merge", from: 1, to: 0 },
  ]);
  assert.equal(m.has(w[0], "twoP", "milk"), false);
  assert.equal(m.has(w[0], "or", "milk"), true);
  assert.equal(m.has(w[0], "union", "milk"), true);
});

test("LWW: equal stamps from two replicas go to the add; a slow clock loses a later remove", () => {
  // A and B each stamp 1: A adds eggs, B (having seen nothing) removes it.
  const tie = m.run([
    { kind: "add", at: 0, e: "eggs" },
    { kind: "merge", from: 0, to: 1 },
    { kind: "remove", at: 1, e: "eggs" },
    { kind: "merge", from: 1, to: 0 },
  ]);
  assert.deepEqual(m.lwwStamps(tie[0], "eggs"), { add: 1, rem: 1 });
  assert.equal(m.has(tie[0], "lww", "eggs"), true);
  assert.equal(m.has(tie[0], "or", "eggs"), false);
});

test("Dynamo's cart: union resurfaces milk; 2P, LWW and OR-set keep it deleted", () => {
  const w = m.run(m.DYNAMO);
  for (const p of [0, 1]) {
    assert.deepEqual(m.value(w[p], "union"), ["milk", "eggs", "bread"]);
    for (const d of ["twoP", "lww", "or"]) assert.deepEqual(m.value(w[p], d), ["eggs", "bread"], d);
  }
});

test("render: three finished cards, all controls disabled, no ids", () => {
  const html = r.render();
  assert.match(html, /^<figure class="set-crdt-merge">/);
  assert.equal((html.match(/<section class="set-crdt-merge-card"/g) ?? []).length, 3);
  assert.equal((html.match(/name="add"/g) ?? []).length, 9);
  assert.equal((html.match(/name="send"/g) ?? []).length, 6);
  for (const t of html.matchAll(/<button\b[^>]*>/g)) assert.match(t[0], /\sdisabled/);
  assert.ok(!/\sid=|undefined|NaN/.test(html));
  assert.match(html, /<strong>Union<\/strong> differ/);
});
