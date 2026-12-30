import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, runAll, simulate, TESTS, TWO, type Test } from "./model.ts";
import { COUNT, EVENTS, NAMES, WAIT } from "./programs.ts";
import { log, paint, render, verdict } from "./render.ts";

const passes = (source: string, lag = 50, tests = TESTS) =>
  runAll(source, lag, tests)
    .filter((r) => r.ok)
    .map((r) => r.id);
const all = TESTS.map((t) => t.id);

test("the eight lines start n(n+1)/2 pods when they run after every notice", () => {
  assert.equal(COUNT.trim().split("\n").length, 8);
  for (const n of [1, 2, 3, 5, 10, 20]) {
    const r = simulate(compile(COUNT), { ...TESTS[0], asked: n }, { room: 500 });
    assert.equal(r.started, (n * (n + 1)) / 2);
    assert.equal(r.peak, r.started);
    assert.equal(r.final, n);
  }
});

test("they start nine when four notices arrive during the second run", () => {
  assert.equal(simulate(compile(COUNT), TESTS[0], { cost: 1 }).started, 9);
});

test("which tests each controller passes", () => {
  assert.deepEqual(passes(COUNT), ["dies"]);
  assert.deepEqual(passes(NAMES), all);
  assert.deepEqual(passes(WAIT), all);
  assert.deepEqual(passes(EVENTS), ["fresh", "repeat", "burst", "dies"]);
});

test("with a cache that is never behind, counting is enough", () => {
  assert.deepEqual(passes(COUNT, 0), all);
  assert.deepEqual(passes(EVENTS, 0), ["fresh", "repeat", "burst", "dies"]);
});

test("a controller that acts on events ends with seven after a restart", () => {
  const [asleep] = runAll(EVENTS, 50).filter((r) => r.id === "asleep");
  assert.equal(asleep.final, 7);
  assert.equal(asleep.runs[0].event, "replicas: 0 to 5");
});

test("two copies: names hold, waiting doesn’t", () => {
  assert.equal(runAll(NAMES, 50, [TWO])[0].peak, 5);
  assert.equal(runAll(WAIT, 50, [TWO])[0].peak, 10);
});

/** A small seeded generator, so that a failure can be repeated. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function history(seed: number): { test: Test; lag: number; cost: number } {
  const r = random(seed);
  const int = (n: number) => Math.floor(r() * n);
  const script: Test["script"] = [];
  let up = true;
  let at = 0;
  for (let i = 0; i < 2 + int(7); i++) {
    at += int(40);
    const what = int(5);
    if (what === 0) script.push({ at, do: "scale", to: int(9) });
    else if (what === 1) script.push({ at, do: "kill" });
    else if (what === 2) script.push({ at, do: "repeat" });
    else {
      script.push({ at, do: up ? "down" : "up" });
      up = !up;
    }
  }
  if (!up) script.push({ at: at + 5, do: "up" });
  const before = int(6);
  return { test: { id: "random", title: "", before, asked: before, script }, lag: int(60), cost: int(3) };
}

test("both repairs hold in 2,000 random histories, and the others don’t", () => {
  const broken: Record<string, number> = {};
  const wrong: Record<string, number> = {};
  for (const [name, source] of Object.entries({ COUNT, NAMES, WAIT, EVENTS })) {
    const make = compile(source);
    broken[name] = wrong[name] = 0;
    for (let seed = 0; seed < 2000; seed++) {
      const { test: t, lag, cost } = history(seed);
      const r = simulate(make, t, { lag, cost });
      if (r.final !== r.want) wrong[name]++;
      if (!r.ok) {
        broken[name]++;
        if (name === "NAMES" || name === "WAIT") assert.fail(`${name}, seed ${seed}: peak ${r.peak} of ${r.most}, final ${r.final} of ${r.want}`);
      }
      // The books balance: pods never drop below none, and the trace ends at the final count.
      assert.ok(r.pods.every(([, n]) => n >= 0));
      assert.equal(r.pods.at(-1)![1], r.final);
    }
  }
  // The numbers in the note.
  assert.deepEqual([broken.COUNT, wrong.COUNT, wrong.EVENTS], [697, 0, 1295]);
});

test("a run that fails is tried again after 5 ms, then 10, 20, 40", () => {
  const r = simulate(() => ({ reconcile: () => { throw new Error("no"); } }), { ...TESTS[0], script: [] });
  assert.deepEqual(r.runs.slice(0, 5).map((x) => x.t), [0, 5, 15, 35, 75]);
  assert.equal(r.error, "no");
});

test("code that is broken, async or endless in pods is reported, not run away with", () => {
  assert.throws(() => compile("function reconcile( {"), SyntaxError);
  assert.throws(() => compile("function reconcil() {}"), /no function called reconcile/);
  assert.throws(() => compile(""), /no function called reconcile/);
  assert.match(runAll("async function reconcile() {}", 50)[0].error, /no async/);
  assert.match(runAll("function reconcile(k, c, api) { for (;;) api.create(k); }", 50)[0].error, /no room/);
  assert.match(runAll("function reconcile() { nope(); }", 50)[0].error, /ReferenceError/);
});

test("the markup shows what the model says", () => {
  const html = render();
  assert.match(html, /1 of 6 tests pass/);
  assert.match(html, /15 on the way to 5/);
  assert.equal(html.match(/name="test"/g)!.length, 6);
  const [r] = runAll(COUNT, 50);
  assert.equal(verdict(r), "15 on the way to 5");
  assert.match(log(r), /<td>1 of 5<\/td><td>creates 4<\/td>/);
  assert.equal(paint('a < "b" // for').trim(), "a &lt; <u>&quot;b&quot;</u> <i>// for</i>");
});
