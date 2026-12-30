import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { chosen, columns, explain, keyOf, PAXOS, replay, twoValues, type Rules } from "./model.ts";
import { BASE, keyHtml, recorded, render, runSvg, START, verdictHtml } from "./render.ts";
import runs from "./runs.json" with { type: "json" };
import { search } from "./search.ts";

const NOTE = new URL("../../../../../../../content/systems/distributed-systems/consensus-and-commit/", import.meta.url);
const table = (file: string) =>
  readFileSync(new URL(`paxos-made-simple-experiments/search/${file}`, NOTE), "utf8").trim().split("\n").map((l) => {
    const [wait, value, refuse, report, need, length, states] = l.split(" ");
    return { r: { wait: Number(wait), value, refuse, report, need: Number(need) } as Rules, length: length === "none" ? null : Number(length), states: Number(states) };
  });
const three = table("settings-3.txt");

test("the figure has the Go search's length and count for every setting, and each run does what it says", () => {
  assert.equal(three.length, 165);
  assert.equal(Object.keys(runs).length, 165);
  for (const { r, length, states } of three) {
    const f = recorded(r);
    assert.deepEqual([f.length, f.states], [length, states], keyOf(r));
    const steps = replay(f.run.split(" "), r);
    const end = steps[steps.length - 1];
    if (length === null) assert.ok(chosen(end, r.need).length > 1 && !twoValues(end, r.need));
    else {
      assert.equal(steps.length - 1, length);
      assert.ok(twoValues(end, r.need));
      assert.ok(!steps.slice(0, -1).some((s) => twoValues(s, r.need)));
    }
    assert.ok(columns(f.run.split(" ")).length <= 9, keyOf(r));
    assert.match(runSvg(r), /^<svg/);
    assert.doesNotMatch(verdictHtml(r), /undefined|NaN/);
  }
});

test("this model's own search agrees on small settings", () => {
  for (const t of three.filter((t) => t.states < 9000)) {
    assert.deepEqual(search(t.r), { length: t.length, states: t.states }, keyOf(t.r));
  }
});

test("what survives three proposals survives four, except where that wasn't run", () => {
  const four = new Map(table("settings-4.txt").map((t) => [keyOf(t.r), t.length]));
  for (const { r, length } of three) {
    if (length !== null) continue;
    if (r.wait === 1) assert.ok(!four.has(keyOf(r)));
    else assert.equal(four.get(keyOf(r)), null, keyOf(r));
  }
});

test("a run is safe exactly when the answers and the acceptances overlap and the rules about them hold", () => {
  for (const { r, length } of three) {
    const overlap = r.wait + r.need > 3;
    const told = r.report === "highest" || r.refuse === "both" || r.wait === 3 || (r.wait === 2 && r.need === 3 && r.value === "highest");
    // With one answer, or a proposal in every acceptor's hands, there is no lower report left to follow.
    const followed = r.value === "highest" || (r.value === "some" && (r.wait !== 2 || r.need === 3) && (r.report === "highest" || r.refuse === "both" || r.wait === 3));
    assert.equal(length === null, overlap && told && followed && r.refuse !== "nothing", keyOf(r));
  }
});

test("without a promise, no way of asking is enough", () => {
  const lengths = [0, 1, 2, 3].map((wait) => ["any", "some", "highest"].map((value) => recorded({ ...PAXOS, wait, value, refuse: "nothing" } as Rules).length));
  assert.deepEqual(lengths, [[6, 6, 6], [8, 8, 8], [10, 10, 10], [12, 12, 12]]);
  for (const wait of [1, 2, 3]) {
    for (const value of ["any", "some", "highest"] as const) {
      const r = { ...PAXOS, wait, value, refuse: "nothing" } as Rules;
      const run = recorded(r).run.split(" ");
      assert.equal(explain(run, r).why.kind, "late");
      // Whoever answered for 2 had accepted nothing by then.
      assert.ok(run.every((m) => m[0] !== "a" || replay(run, r).at(-1)!.acc[Number(m[1]) - 1].answers[Number(m[2])] === 0));
    }
  }
});

test("the three runs the text describes", () => {
  const why = (change: Partial<Rules>) => {
    const r = { ...PAXOS, ...change };
    return [recorded(r).length, explain(recorded(r).run.split(" "), r).why.kind];
  };
  assert.deepEqual(why({ value: "some" }), [14, "lower"]);
  assert.deepEqual(why({ report: "last" }), [14, "last"]);
  assert.deepEqual(why({ value: "any" }), [10, "ignored"]);
  assert.equal(recorded({ ...PAXOS, report: "last", refuse: "both" }).length, null);
  assert.equal(recorded(PAXOS).states, 490096);
  // Without raising the promise on acceptance: 490,096. With it: the count of the earlier checker, check.py.
  const fixture = JSON.parse(readFileSync(new URL("paxos-made-simple-paxos-rule-breaker/fixture.json", NOTE), "utf8")) as { off: string[]; states: number; shortest: number | null }[];
  const old = (off: string) => fixture.find((f) => f.off.join() === off)!;
  for (const [off, change] of [["", {}], ["p2c", { value: "any" }], ["highest", { value: "some" }]] as const) {
    const f = recorded({ ...PAXOS, refuse: "both", ...change } as Rules);
    assert.deepEqual([f.states, f.length], [old(off).states, old(off).shortest], off);
  }
});

test("the printed Python reaches the states this model reaches", () => {
  const out = execFileSync("python3", [new URL("paxos-made-simple-experiments/rules.py", NOTE).pathname, "2"], { encoding: "utf8" });
  assert.equal(out, "7160 states\n0 with two values chosen\n");
  const full = readFileSync(new URL("paxos-made-simple-experiments/rules-results.txt", NOTE), "utf8");
  assert.match(full, /^490096 states\n0 with two values chosen\n$/);
});

test("the runs told in words are the ones drawn", () => {
  assert.equal(recorded(START.ask).run, "a11 a21 a12 a22 i1x c11 c21 i2y c12 c22");
  const last: Rules = { ...PAXOS, report: "last" };
  assert.equal(recorded(last).run, "a11 a21 a12 a22 i1x i2y c12 c32 c31 a23 a33 i3x c13 c23");
  const end = replay(recorded(last).run.split(" "), last).at(-1)!;
  assert.deepEqual([end.acc[1].answers[3], end.acc[2].answers[3], end.acc[2].answers[2]], [0, 1, -1]); // A2 nothing, A3 1x, and A3 was never asked about 2
  assert.equal(recorded({ ...PAXOS, value: "some" }).run, "a11 a21 a12 a22 i1x c31 i2y c12 c22 a13 a33 i3x c13 c23");
  // Asking all three without a promise: two steps longer.
  assert.equal(recorded({ ...BASE.ask, wait: 3 }).length, 12);
  assert.equal(recorded({ ...PAXOS, wait: 3, refuse: "nothing", need: 3 }).run, "a11 a21 a31 a12 a22 a32 i1x c11 c21 c31 i2y c12 c22 c32");
  // Paxos as the figure opens on it: two proposals chosen, both with x.
  assert.equal(recorded(START.all).run, "a11 a21 i1x c11 c21 a12 a22 i2x c12 c22");
});

test("six of the nine changes to one phrase break Paxos, and so does every setting without a promise", () => {
  const offered = { wait: [1, 2, 3], report: ["highest", "last"], refuse: ["answered", "both", "nothing"], value: ["any", "some", "highest"], need: [1, 2, 3] };
  const changes = Object.entries(offered).flatMap(([k, all]) => all.filter((v) => v !== PAXOS[k as keyof Rules]).map((v) => ({ ...PAXOS, [k]: v }) as Rules));
  assert.equal(changes.length, 9);
  assert.equal(changes.filter((r) => recorded(r).length !== null).length, 6);
  assert.ok(three.every(({ r, length }) => r.refuse !== "nothing" || length !== null));
});

test("the opening gives the reason, and the key has only what is drawn", () => {
  assert.match(render("ask"), /Two values are chosen, in 10 steps\.<\/b> A1 and A2 answered/);
  assert.match(verdictHtml(START.ask), /<\/b> A1 and A2 answered/);
  assert.match(render("all"), /No run chooses two values\.<\/b> The search went through all 490,096 states/);
  assert.match(keyHtml(START.ask), /second value/);
  assert.doesNotMatch(keyHtml(PAXOS), /second value/);
  assert.doesNotMatch(keyHtml({ ...BASE.ask, wait: 0 }), /answer/);
});
