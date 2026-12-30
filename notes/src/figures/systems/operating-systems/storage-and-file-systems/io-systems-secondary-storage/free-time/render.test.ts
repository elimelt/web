import assert from 'node:assert/strict';
import test from 'node:test';
import { at, disk, ROWS, share, slept } from './model.ts';
import { render } from './render.ts';

const round = (v: number, to = 1) => Math.round(v / to) * to;

test('what the text says about sleeping', () => {
  assert.equal(at(4).other[0], 0);
  assert.equal(round(at(4).answer[0]), 14);
  assert.ok(at(4).answer[0] / 4.07 > 3);
  assert.equal(round(at(35).answer[0]), 45);
  assert.equal(round(at(35).other[0]), 29);
  assert.ok(share(at(13200)) > 0.98);
  // About 10 us late, however long the wait.
  for (const r of slept.filter((v) => v.wait >= 8)) assert.ok(r.answer[0] - r.wait > 9.5 && r.answer[0] - r.wait < 12, `${r.wait}`);
});

test('a program that watches notices at once and leaves the other nearly nothing', () => {
  for (const r of ROWS.filter((v) => v.how === 'watch' && v.wait >= 2)) {
    assert.ok(r.answer[0] - r.wait < 0.1);
    assert.ok(share(r) < 0.02);
  }
});

test('a real read leaves about half', () => {
  assert.ok(share(disk) > 0.45 && share(disk) < 0.6);
  assert.ok(!/NaN|undefined/.test(render()));
});
