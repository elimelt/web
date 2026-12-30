import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FLUSH, RESET, run, wrong } from './model.ts';

const recorded = readFileSync(
  new URL('../../../../../../content/hardware/computer-architecture/rtl-reading-lab-experiments/bench/bht.txt', import.meta.url),
  'utf8',
).trim().split('\n').map((l) => l.split(' '));

test('the model does what the simulated bht.sv did', () => {
  for (const [name, start] of [['reset', RESET], ['flush', FLUSH]] as const) {
    const mine = run(start).map((t) => [name, `${t.trip}`, `${+t.valid}`, t.counter.toString(2).padStart(2, '0'), `${+t.guess}`, `${+t.taken}`]);
    assert.deepEqual(mine, recorded.filter((r) => r[0] === name));
  }
});

test('reset costs one more miss than a flush, on the second trip', () => {
  const misses = (s: typeof RESET) => run(s).filter(wrong).map((t) => t.trip);
  assert.deepEqual(misses(RESET), [2, 8, 16]);
  assert.deepEqual(misses(FLUSH), [8, 16]);
});
