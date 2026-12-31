// The figure shows recorded runs, so the tests check that runs.json is what the
// raw log holds, that every sentence matches the recorded state at its moment,
// and that hosts are cut off exactly while no open path joins them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CABLES, swOf, type Sw } from "../drawing.ts";
import { PAIRS, RUNS, at, steps, type Change } from "./model.ts";
import { barsHtml, compared, drawing, render, stepsHtml } from "./render.ts";

const dir = new URL("../../../../../../../content/systems/networks/2-direct-links/switching-experiments/", import.meta.url);
type Raw = { what: string; outage: Record<string, [number, number] | null>; log: [number, string, string, string][] };
const raw = readFileSync(new URL("stp.jsonl", dir), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Raw);
const WHAT: Record<Change, string> = { plug: "plug s1-s3", cut12: "cut s1-s2", cut13: "cut s1-s3", cut23: "cut s2-s3" };
const changes = Object.keys(WHAT) as Change[];

test("each run is one of the five recorded, and its range covers all five", () => {
  for (const c of changes) {
    const same = raw.filter((r) => r.what === WHAT[c]);
    assert.equal(same.length, 5);
    const logs = same.map((r) => JSON.stringify(r.log.filter((x) => x[1] !== "root").map(([t, k, p, v]) => [Math.max(0, t), `${k} ${p}`, v])));
    assert.ok(logs.includes(JSON.stringify(RUNS[c].log)), c);
    for (const r of same) {
      const worst = Math.max(0, ...Object.values(r.outage).map((x) => (x ? x[1] - x[0] : 0)));
      assert.ok(worst >= RUNS[c].least - 0.06 && worst <= RUNS[c].most + 0.06, `${c} ${worst}`);
    }
  }
});

test("two hosts are cut off exactly while no open path joins their switches", () => {
  const sw = { A: 1, B: 2, C: 3 } as const;
  for (const c of changes) {
    for (let t = 0; t <= 56; t += 0.5) {
      const m = at(RUNS[c], t);
      const group = new Map<Sw, number>([[1, 1], [2, 2], [3, 3]]);
      for (let k = 0; k < 3; k++) {
        for (const [a, b] of CABLES) {
          if (m.port[a] !== "forwarding" || m.port[b] !== "forwarding") continue;
          const g = Math.min(group.get(swOf(a))!, group.get(swOf(b))!);
          group.set(swOf(a), g);
          group.set(swOf(b), g);
        }
      }
      for (const p of PAIRS) {
        const joined = group.get(sw[p[0] as "A"]) === group.get(sw[p[1] as "A"]);
        const gap = RUNS[c].cut[p];
        const cut = !!gap && t >= gap[0] && t < gap[1];
        const edge = !!gap && (Math.abs(t - gap[0]) < 0.6 || Math.abs(t - gap[1]) < 0.6);
        if (!edge) assert.equal(cut, !joined, `${c} ${p} at ${t}`);
      }
    }
  }
});

test("no moment has a loop of open ports", () => {
  for (const c of changes) for (let t = 0; t <= 56; t += 0.1) assert.ok(Object.values(at(RUNS[c], t).port).some((s) => s !== "forwarding"), `${c} ${t}`);
});

test("the sentences describe the recorded state", () => {
  const see = (c: Change, i: number) => at(RUNS[c], steps(c)[i].at);
  assert.equal(see("plug", 1).port["3.3"], "blocking");
  assert.equal(see("plug", 1).away[3], 1);
  assert.equal(see("plug", 0).away[3], 2);
  assert.equal(see("cut12", 0).root[2], 2);
  assert.equal(see("cut12", 1).root[2], 2);
  assert.equal(see("cut12", 1).port["3.3"], "blocking");
  assert.equal(RUNS.cut12.log.some(([t, k]) => k === "holds s3p3" && t > 0 && t < 15), false, "S3 keeps the old message");
  // S2 hears of S1 again within 2 s of port 3 starting to open.
  assert.equal(see("cut12", 2).port["3.3"], "listening");
  const t = steps("cut12")[2].at;
  assert.equal(steps("cut12")[2].time, "19 s");
  assert.deepEqual([at(RUNS.cut12, t + 2).root[2], at(RUNS.cut12, t + 2).away[2]], [1, 2]);
  assert.equal(see("cut13", 0).port["3.3"], "listening");
  assert.equal(see("cut13", 0).away[3], 2);
  assert.equal(at(RUNS.cut23, 0).port["3.4"], "forwarding");
});

test("the messages shown at the blocked port are the ones that keep it blocked", () => {
  const see = (c: Change, i: number) => compared(at(RUNS[c], steps(c)[i].at));
  assert.deepEqual(see("plug", 0), []);
  assert.deepEqual(see("plug", 1), [["S2 sends", "S1, 1, S2"], ["S3 would send", "S1, 1, S3"]]);
  assert.deepEqual(see("cut12", 1), [["S2 now sends", "S2, 0, S2"], ["S3 has kept", "S1, 1, S2"]]);
  assert.deepEqual(see("cut12", 2), []);
  assert.deepEqual(see("cut13", 0), []);
  // Lower wins, compared from the left; all numbers here have one digit.
  assert.ok("S1, 1, S2" < "S1, 1, S3" && "S1, 1, S2" < "S2, 0, S2");
});

test("everything draws", () => {
  for (const c of changes) steps(c).forEach((_, i) => assert.doesNotMatch(drawing(c, i) + stepsHtml(c, i, true) + barsHtml(c, i), /undefined|NaN/, `${c} ${i}`));
  assert.match(render(), /30 s cut off/);
});
