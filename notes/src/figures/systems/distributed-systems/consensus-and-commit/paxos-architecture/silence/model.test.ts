import assert from "node:assert/strict";
import { test } from "node:test";
import { END, EPS, NEVER, RENEW, SILENT_MAX, SILENT_MIN, STEP, TERM, clamp, isLate, simulate } from "./model.ts";

const settings: { silent: number; wake: number }[] = [];
for (let silent = SILENT_MIN; silent <= SILENT_MAX; silent += 1) for (let wake = silent + STEP; wake <= NEVER; wake += STEP) settings.push({ silent, wake });

/** The same system run tick by tick, two processes and a group that only see their own state. */
function ticks({ silent, wake }: { silent: number; wake: number }) {
  const group = { holder: 1, until: TERM + EPS, decisions: [0], grant: null as number | null };
  const p1 = { until: TERM - EPS, nextRenew: RENEW, nextWrite: 0.5, held: false, stopped: false };
  const p2 = { nextWrite: Infinity, nextRenew: Infinity };
  const w1: number[] = [], w2: number[] = [], late: number[] = [], may1: number[] = [];
  let served = 0, unserved = 0;
  for (let i = 0; i < END * 2; i++) {
    const t = i / 2;
    if (group.holder === 1 && t >= group.until) {
      group.holder = 2;
      group.grant = t;
      group.decisions.push(t);
      p2.nextWrite = t + 0.5;
      p2.nextRenew = t + RENEW;
    }
    const asleep = t > silent && t < wake;
    const renew = () => {
      if (group.holder !== 1) return void (p1.stopped = true);
      group.until = t + TERM + EPS;
      group.decisions.push(t);
      p1.until = t + TERM - EPS;
      p1.nextRenew = t + RENEW;
    };
    if (!asleep && !p1.stopped) {
      if (p1.held) {
        if (group.holder === 2) late.push(t);
        p1.held = false;
        renew();
        p1.nextWrite = t + 1;
      } else {
        if (t === p1.nextRenew) renew();
        if (t === p1.nextWrite && t < p1.until) {
          if (t === silent) p1.held = true;
          else w1.push(t), (p1.nextWrite = t + 1);
        }
      }
    }
    if (t < p1.until) may1.push(t);
    if (t === p2.nextWrite) w2.push(t), (p2.nextWrite += 1);
    if (t === p2.nextRenew) group.decisions.push(t), (p2.nextRenew += RENEW);
    const p1Serves = !p1.stopped && (t < silent || t >= wake);
    if (p1Serves || group.holder === 2) served += 0.5;
    else unserved += 0.5;
  }
  return { group, w1, w2, late, unserved, may1 };
}

test("agrees with a tick by tick run on every setting", () => {
  assert.ok(settings.length > 300);
  for (const s of settings) {
    const r = simulate(s), k = ticks(s), at = JSON.stringify(s);
    assert.equal(r.grant, k.group.grant, at);
    assert.deepEqual(r.decisions, k.group.decisions, at);
    assert.deepEqual(r.writes1, k.w1, at);
    assert.deepEqual(r.writes2, k.w2, at);
    assert.deepEqual(isLate(r) ? [r.held] : [], k.late, at);
    assert.equal(r.gap, k.unserved, at);
    const inMay = (t: number) => r.may1.some(([a, b]) => t >= a && t < b);
    for (let t = 0; t < END; t += 0.5) assert.equal(inMay(t), k.may1.includes(t), `${at} at ${t}`);
  }
});

test("once P2 has the lease, the group's side is the same whenever P1 wakes", () => {
  for (const s of settings) {
    const r = simulate(s), crash = simulate({ silent: s.silent, wake: NEVER });
    if (r.grant === null) continue;
    assert.deepEqual([r.grant, r.decisions, r.writes2, r.gap], [crash.grant, crash.decisions, crash.writes2, crash.gap]);
  }
});

test("the sentences of the note", () => {
  assert.equal(simulate({ silent: 6.5, wake: NEVER }).gap, 10.5);
  const gaps = settings.filter((s) => s.wake === NEVER).map((s) => simulate(s).gap);
  assert.equal(Math.max(...gaps), 10.5);
  assert.equal(Math.min(...gaps), 8.5);
  // P1's own check never passes while P2 holds the lease.
  for (const s of settings) {
    const r = simulate(s);
    if (r.grant !== null) for (const [, to] of r.may1) assert.ok(to <= r.grant - 2 * EPS);
  }
});

test("settings are kept in range", () => {
  assert.deepEqual(clamp({ silent: -5, wake: -5 }), { silent: SILENT_MIN, wake: SILENT_MIN + STEP });
  assert.deepEqual(clamp({ silent: 99, wake: 99 }), { silent: SILENT_MAX, wake: NEVER });
});
