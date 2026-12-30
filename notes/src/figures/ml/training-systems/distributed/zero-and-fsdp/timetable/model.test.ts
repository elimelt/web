import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GATHERS, LEADS, START, parse, simulate, span, type Setting } from "./model.ts";

const SETTINGS: Setting[] = LEADS.flatMap((lead) => GATHERS.flatMap((gather) => [false, true].map((keep) => ({ lead, gather, keep }))));

/** Independent reference: the same machine stepped by a clock that ticks 24 times per unit. */
function clock({ lead, gather, keep }: Setting, layers: number) {
  const K = 24;
  const jobs = Array.from({ length: 2 * layers }, (_, n) => ({
    need: n < layers || (!keep && n > layers) ? gather * K : 0,
    work: (n < layers ? 1 : 2) * K,
    layer: n < layers ? n : 2 * layers - 1 - n,
  }));
  const queue: { kind: "gather" | "send"; n: number; left: number }[] = [];
  const have = new Set<number>();
  const open = new Map<number, number>(); // layer -> visits that still want it
  let n = 0;
  let asked = 0;
  let left = jobs[0].work;
  let t = 0;
  let idle = 0;
  let held = 0;
  const ask = () => {
    while (asked < jobs.length && asked <= n + lead) {
      if (jobs[asked].need) queue.push({ kind: "gather", n: asked, left: jobs[asked].need });
      else have.add(asked);
      asked++;
    }
  };
  ask();
  while (n < jobs.length || queue.length) {
    const job = queue[0];
    // A gather takes its memory when the link starts on it.
    if (job?.kind === "gather" && !open.has(job.n)) open.set(job.n, 1);
    held = Math.max(held, open.size);
    const running = n < jobs.length && have.has(n);
    if (running) left--;
    else idle++;
    if (job && --job.left === 0) {
      queue.shift();
      if (job.kind === "gather") have.add(job.n);
    }
    t++;
    if (running && left === 0) {
      // The weights go, unless the way back finds them here.
      const back = 2 * layers - 1 - n;
      const stays = n < layers && (keep || n === layers - 1);
      open.delete(n);
      if (stays) open.set(back, 1);
      if (n >= layers) queue.push({ kind: "send", n, left: gather * K });
      n++;
      if (n < jobs.length) left = jobs[n].work;
      ask();
    }
  }
  return { total: t / K, waiting: idle / K, held };
}

test("the timetable is the one a clock gives", () => {
  for (const s of SETTINGS)
    for (const layers of [2, 3, 8, 13]) {
      const { total, waiting, held } = simulate(s, layers);
      const c = clock(s, layers);
      assert.ok(Math.abs(total - c.total) < 1e-9 && Math.abs(waiting - c.waiting) < 1e-9, JSON.stringify([s, layers, total, c]));
      assert.equal(held, c.held, JSON.stringify([s, layers]));
    }
});

test("a gather never delays a layer that has its weights, and the link carries one thing at a time", () => {
  for (const s of SETTINGS) {
    const { visits, total } = simulate(s);
    const busy = visits
      .flatMap((v) => [[v.from, v.ready], [v.sendFrom, v.sendTo]])
      .filter(([a, b]) => b > a)
      .sort((a, b) => a[0] - b[0]);
    busy.forEach(([a], i) => assert.ok(i === 0 || a >= busy[i - 1][1] - 1e-9));
    visits.forEach((v, i) => assert.ok(v.run >= v.ready && (i === 0 || v.run >= visits[i - 1].end)));
    assert.ok(total <= span(s.gather));
  }
});

test("the numbers in the note", () => {
  const w = (text: string) => {
    const { waiting, held, total } = simulate(parse(text, START));
    return [waiting, total, held];
  };
  assert.deepEqual(w("lead 0"), [11.5, 35.5, 1]);
  assert.deepEqual(w("lead 1"), [1, 25, 2]);
  assert.deepEqual(w("lead 2"), [1, 25, 3]);
  assert.deepEqual(w("lead 4"), [1, 25, 5]);
  assert.deepEqual(w("lead 1, gather 1"), [2, 26, 2]);
  assert.deepEqual(w("lead 2, gather 1.5"), [10.5, 34.5, 3]);
  assert.deepEqual(w("lead 4, gather 1.5"), [10.5, 34.5, 4]);
  // 15 gathers and 8 sends of 1.5 fill the whole of that step.
  assert.equal((15 + 8) * 1.5, 34.5);
  assert.deepEqual(w("lead 1, gather 1.5, keep"), [6.5, 30.5, 8]);
});

test("PyTorch opens as many layers at once as the timetable says", () => {
  const url = new URL("../../../../../../../content/ml/training-systems/distributed/zero-and-fsdp/", import.meta.url);
  const recorded = (name: string) => {
    const { ranks } = JSON.parse(readFileSync(new URL(`runs/trace-reshard-${name}.json`, url), "utf8"));
    return ranks.map((r: { events: { kind: string; unit: string }[] }) => {
      const open = new Set<string>();
      let most = 0;
      for (const e of r.events) {
        if (!e.unit?.startsWith("blocks.")) continue;
        if (e.kind === "ag_start") open.add(e.unit);
        if (e.kind === "reshard") open.delete(e.unit);
        most = Math.max(most, open.size);
      }
      return most;
    });
  };
  const model = (lead: number, keep = false) => simulate({ lead, gather: 0.5, keep }, 4).held;
  assert.deepEqual(recorded("true-prefetch-off"), Array(4).fill(model(0)));
  assert.deepEqual(recorded("true-prefetch-explicit"), Array(4).fill(model(1)));
  assert.deepEqual(recorded("true-prefetch-explicit2"), Array(4).fill(model(2)));
  assert.deepEqual(recorded("false-prefetch-default"), Array(4).fill(model(0, true)));
});
