// Checks the tricolor marking model against a brute-force reachability
// reference written here: under random interleavings of marker steps and
// mutator actions on random graphs, neither barrier lets the sweep free an
// object reachable from the roots (and SATB keeps everything reachable when
// marking began), while with no barrier random search finds schedules that
// free a reachable object.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/tricolor-marking/model.ts");
const r = await load("components/tricolor-marking/render.ts");

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

// Reference: follow every field from the roots, whether or not the target is
// still allocated. A reached object that the sweep freed is a dangling reference.
function refReach(s) {
  const byId = new Map(s.objs.map((o) => [o.id, o]));
  const seen = new Set();
  const todo = s.objs.filter((o) => o.root).map((o) => o.id);
  while (todo.length) {
    const id = todo.shift();
    if (seen.has(id)) continue;
    const o = byId.get(id);
    seen.add(id);
    for (const f of o.fields) if (f !== null) todo.push(f);
  }
  return seen;
}

function randomGraph(s, rand) {
  const targets = s.objs.filter((o) => !o.root && o.live).map((o) => o.id);
  for (const o of s.objs) {
    if (!o.live) continue;
    o.fields = o.fields.map(() => (rand() < 0.55 ? targets[Math.floor(rand() * targets.length)] : null));
  }
  s.snapshot = [...refReach(s)].sort();
}

function randomAction(s, rand) {
  const live = s.objs.filter((o) => o.live).map((o) => o.id);
  const pick = (xs) => xs[Math.floor(rand() * xs.length)];
  const x = rand();
  if (x < 0.4) return { k: "mark" };
  if (x < 0.7) return { k: "add", u: pick(live), v: pick(live) };
  if (x < 0.93) {
    const edges = s.objs.filter((o) => o.live).flatMap((o) => o.fields.filter((f) => f).map((f) => ({ u: o.id, v: f })));
    if (!edges.length) return { k: "mark" };
    return { k: "del", ...pick(edges) };
  }
  return { k: "alloc", u: pick(live) };
}

/** Runs one random schedule; returns the state after the sweep plus observations. */
function trial(barrier, seed, steps = 30) {
  const rand = rng(seed);
  const s = m.fresh(barrier, false);
  if (seed % 3 !== 0) randomGraph(s, rand); // a third of the trials use the figure's own graph
  const snapshot = new Set(s.snapshot);
  let strongViolations = 0;
  const n = 1 + Math.floor(rand() * steps);
  for (let i = 0; i < n; i++) {
    m.apply(s, randomAction(s, rand));
    // strong tricolor invariant: no black object points to a white one
    for (const o of s.objs) {
      if (!o.live || o.color !== "black") continue;
      for (const f of o.fields) if (f && m.get(s, f).color === "white") strongViolations++;
    }
  }
  // the marker drains the stack; at that moment no reachable object may be white
  while (s.stack.length) m.markStep(s);
  const reach = refReach(s);
  const whiteReachable = [...reach].filter((id) => m.get(s, id).color === "white");
  m.finish(s);
  const after = refReach(s);
  const dangling = [...after].filter((id) => !m.get(s, id).live);
  return { s, snapshot, whiteReachable, dangling, strongViolations, reach };
}

test("the preset schedule loses C and F with no barrier, and nothing with either barrier", () => {
  const acts = m.SCRIPTS["lost-object"].actions;
  const none = m.run("none", acts);
  assert.deepEqual([...none.sweep.lost].sort(), ["C", "F"]);
  assert.deepEqual([...none.sweep.freed].sort(), ["C", "F", "I", "J", "K", "L"]);
  for (const b of ["insertion", "deletion"]) {
    const s = m.run(b, acts);
    assert.deepEqual(s.sweep.lost, [], b);
    assert.deepEqual([...s.sweep.freed].sort(), ["I", "J", "K", "L"], b);
  }
  // before the two mutator actions, A is black, B grey and C white: the precondition of the bug
  const s = m.run("none", acts.slice(0, 5));
  assert.equal(m.get(s, "A").color, "black");
  assert.equal(m.get(s, "B").color, "grey");
  assert.equal(m.get(s, "C").color, "white");
});

test("the script stepper replays the same schedule", () => {
  const s = m.fresh("none");
  const n = m.SCRIPTS["lost-object"].actions.length;
  for (let i = 0; i < n; i++) m.scriptStep(s, "lost-object");
  assert.equal(m.scriptStep(s, "lost-object"), false);
  assert.equal(s.phase, "swept");
  assert.deepEqual([...s.sweep.lost].sort(), ["C", "F"]);
});

test("model reachability agrees with the reference on random states", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const rand = rng(seed * 7);
    const s = m.fresh("none", false);
    randomGraph(s, rand);
    for (let i = 0; i < 10; i++) m.apply(s, randomAction(s, rand));
    assert.deepEqual([...m.reachable(s)].sort(), [...refReach(s)].sort(), `seed ${seed}`);
  }
});

for (const barrier of ["insertion", "deletion"]) {
  test(`${barrier} barrier: no reachable object is white when marking ends, over 4000 random schedules`, () => {
    for (let seed = 1; seed <= 4000; seed++) {
      const t = trial(barrier, seed);
      assert.deepEqual(t.whiteReachable, [], `seed ${seed}`);
      assert.deepEqual(t.dangling, [], `seed ${seed}`);
      assert.deepEqual(t.s.sweep.lost, [], `seed ${seed}`);
      if (barrier === "insertion") assert.equal(t.strongViolations, 0, `strong invariant, seed ${seed}`);
      if (barrier === "deletion") {
        // snapshot at the beginning: everything reachable when marking started survives
        for (const id of t.snapshot) assert.ok(t.s.objs.find((o) => o.id === id).live, `SATB kept ${id}, seed ${seed}`);
      }
    }
  });
}

test("no barrier: random search finds schedules that free a reachable object", () => {
  let found = 0;
  let example = null;
  for (let seed = 1; seed <= 4000; seed++) {
    const t = trial("none", seed);
    if (t.dangling.length) {
      found++;
      example ??= { seed, t };
      // the model's own verdict agrees with the reference
      assert.deepEqual([...t.s.sweep.lost].sort(), [...t.dangling].sort(), `seed ${seed}`);
    }
  }
  assert.ok(found > 0, "expected at least one counterexample");
  assert.ok(example.t.whiteReachable.length > 0);
});

test("barriers do not change a schedule without concurrent mutation", () => {
  for (const b of ["none", "insertion", "deletion"]) {
    const s = m.fresh(b, false);
    m.finish(s);
    assert.deepEqual([...s.sweep.freed].sort(), ["I", "J", "K", "L"]);
    assert.deepEqual(s.sweep.floating, []);
  }
});

test("SATB keeps a snapshot-reachable object that the mutator disconnects (floating garbage)", () => {
  const acts = [{ k: "del", u: "R2", v: "B" }];
  const satb = m.run("deletion", acts);
  m.finish(satb);
  assert.deepEqual([...satb.sweep.floating].sort(), ["B", "C", "E", "F", "H"]);
  const ins = m.run("insertion", acts);
  m.finish(ins);
  assert.deepEqual(ins.sweep.floating, []);
  assert.ok(ins.sweep.freed.includes("B"));
});

test("render produces the figure with disabled controls and every object", () => {
  const html = r.render({ preset: "lost-object" });
  assert.match(html, /<figure class="tm"/);
  assert.ok(!/<button(?![^>]*disabled)/.test(html), "all buttons disabled at build time");
  for (const id of ["R1", "R2", "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"]) assert.match(html, new RegExp(`data-node="${id}"`));
  assert.match(r.render({ barrier: "deletion" }), /data-barrier="deletion"/);
});
