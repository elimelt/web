import assert from "node:assert/strict";
import { test } from "node:test";
import { arrivals, MAX_TERM, RATE, READS, run, share, SPAN } from "./model.ts";

const cuts = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [!!(n & 1), !!(n & 2), !!(n & 4)]);

// The same rules, written as a server and caches that handle one event after another.
function events(term: number, write: number, cut: boolean[]) {
  type E = { t: number; i: number };
  const queue: E[] = READS.flatMap((ts, i) => ts.map((t) => ({ t, i }))).sort((a, b) => a.t - b.t);
  const until = [0, 0, 0];
  const holds = [false, false, false]; // whether the copy is the new price
  let pending = false;
  let price = false;
  const log: string[] = [];
  let done = -1;
  const settle = (t: number) => {
    if (!pending && done < 0 && t >= write) {
      pending = true;
      for (let i = 0; i < 3; i++) if (!cut[i]) until[i] = 0;
    }
    if (pending && until.every((u) => u <= t)) {
      done = Math.max(write, ...until);
      pending = false;
      price = true;
    }
  };
  for (const { t, i } of queue) {
    settle(t);
    if (t < until[i]) log.push(`${i} hit ${holds[i]}`);
    else if (cut[i] && t >= write) log.push(`${i} lost`);
    else {
      log.push(`${i} ask ${price}`);
      if (!pending) [until[i], holds[i]] = [t + term, price];
    }
  }
  settle(Infinity);
  return { log, done };
}

test("agrees with an event by event server, at every setting", () => {
  for (let term = 0; term <= MAX_TERM; term += 3) {
    for (let write = 0; write <= SPAN; write += 5) {
      for (const cut of cuts) {
        const a = run(term, write, cut);
        const b = events(term, write, cut);
        const log = a.lanes
          .flatMap((l, i) => l.reads.map((r) => ({ t: r.t, s: r.kind === "lost" ? `${i} lost` : `${i} ${r.kind} ${!r.old}` })))
          .sort((x, y) => x.t - y.t)
          .map((x) => x.s);
        assert.deepEqual(log, b.log, `${term} ${write} ${cut}`);
        if (b.done >= 0) assert.ok(Math.abs(a.done - b.done) < 1e-9 || a.done > SPAN, `${term} ${write} ${cut}: ${a.done} ${b.done}`);
      }
    }
  }
});

test("no read returns the old price once the write is done, and no write waits longer than a term", () => {
  for (let term = 0; term <= MAX_TERM; term++) {
    for (let write = 0; write <= SPAN; write += 2) {
      for (const cut of cuts) {
        const r = run(term, write, cut);
        assert.ok(r.done - write <= term + 1e-9);
        if (!cut.includes(true)) assert.equal(r.done, write);
        for (const l of r.lanes) for (const x of l.reads) if (x.kind !== "lost") assert.equal(x.old, x.t < r.done);
      }
    }
  }
});

test("over a long time the share of reads that ask is 1 / (1 + rate x term)", () => {
  const long = [21, 22, 23].map((s) => arrivals(s, 60_000));
  for (const term of [0, 2, 10, 30]) {
    const r = run(term, 60_000, [false, false, false], long);
    assert.ok(Math.abs(r.asked / r.total / share(term) - 1) < 0.02, `${term}: ${r.asked / r.total} ${share(term)}`);
  }
  assert.equal(Math.round(share(10) * 100), 10);
  assert.equal(Math.round(share(30) * 100), 4);
  assert.equal(Math.round(share(2) * 100), 37);
  assert.equal(RATE, 0.864);
});
