import assert from "node:assert/strict";
import { test } from "node:test";
import { Job, Machine, gaps, type Policy, type Settings } from "./model.ts";
import reference from "./reference.json" with { type: "json" };

interface Case {
  case: number;
  policy: Policy;
  admission: number | "fit";
  now: number;
  worked: number;
  finished: number[];
  faults: number[];
  stays: number[][][];
  refs?: string[];
  starts?: number[];
  settings?: Settings;
}

test("finish times, faults and stays agree with the second implementation (refsim.py)", () => {
  let setup: Case | null = null;
  let checked = 0;
  let outs = 0;
  for (const c of reference as unknown as Case[]) {
    if (c.refs) setup = c;
    const programs = setup!.refs!.map((s) => {
      const refs = Uint8Array.from(s, (ch) => ch.charCodeAt(0) - 48);
      return { name: "", refs, pages: Math.max(...refs) + 1 };
    });
    const m: Machine = new Machine(setup!.starts!.map((at, i) => new Job(programs[i % 3], at, 450, 1 + (c.case % 3))), setup!.settings);
    m.policy = c.policy;
    m.admission = c.admission;
    m.run(1e9);
    const label = `case ${c.case} ${c.policy} ${c.admission}`;
    assert.deepEqual(m.jobs.map((j) => j.faults), c.faults, label);
    assert.deepEqual(m.jobs.map((j) => j.finished), c.finished, label);
    assert.deepEqual(m.jobs.map((j) => j.stays), c.stays, label);
    assert.equal(m.worked, c.worked, label);
    if (c.stays.some((s) => s.length > 1)) outs++;
    checked++;
  }
  assert.equal(checked, 120);
  assert.ok(outs >= 3, `programs were taken out and let in again in ${outs} cases`);
});

test("gaps() is the distance to the next use, round the end", () => {
  assert.deepEqual([...gaps(Uint8Array.from([0, 1, 0, 2, 1]))], [2, 3, 3, 5, 2]);
});

test("stopping and going on gives the same run as going through", () => {
  const refs = Uint8Array.from({ length: 700 }, (_, i) => (i * i) % 23);
  const make = () => {
    const m = new Machine([0, 100, 200].map((s) => new Job({ name: "", refs, pages: 23 }, s, 2000)), { frames: 30, fault: 50, burst: 90, input: 100, slice: 1_000, window: 60 });
    m.admission = 3;
    return m;
  };
  const a = make();
  a.run(1e7);
  const b = make();
  for (let t = 90; b.jobs.some((j) => j.finished < 0); t += 90) b.run(t);
  // A stop ends the turn of whoever is running, so only totals must agree.
  assert.equal(b.worked, a.worked);
});
