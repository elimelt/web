import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { nearest, parse, seek, serve, soonest, SPAN, START, TURN, waiting, type Arm, type Read } from './model.ts';
import { plot, RATES, render } from './render.ts';

const measured = JSON.parse(readFileSync(new URL('../../../../../../../content/systems/operating-systems/storage-and-file-systems/io-experiments/disk_orders.json', import.meta.url), 'utf8'));
const rnd = ((x) => () => (x = (x * 48271) % 2147483647) / 2147483647)(20);

// Brute force: turn the platter in small steps until the arm is there and the sector is under it.
function stepped(arm: Arm, r: Read): number {
  const there = arm.t + seek(arm.track, r.track);
  for (let k = 0; ; k++) {
    const t = (k + r.angle) * TURN;
    if (t >= there - 1e-9) return t - arm.t;
  }
}

test('a read is served when its sector next comes round after the arm arrives', () => {
  for (let i = 0; i < 2000; i++) {
    const arm = { t: rnd() * TURN, track: rnd() };
    const reads = [{ track: rnd(), angle: rnd() }];
    const s = serve(arm, reads, 0);
    assert.ok(Math.abs(s.total - stepped(arm, reads[0])) < 1e-6);
    assert.ok(arm.t + s.total <= SPAN, 'always on the drawing');
  }
});

test('the average seek is 9 ms, and the nearest track is wrong as often as the Python drive says', () => {
  let sum = 0;
  for (let i = 0; i < 200000; i++) sum += seek(rnd(), rnd());
  assert.ok(Math.abs(sum / 200000 - 9) < 0.05);
  for (const n of [4, 8, 16]) {
    let wrong = 0;
    for (let i = 0; i < 40000; i++) {
      const arm = { t: rnd() * TURN, track: rnd() };
      const reads = Array.from({ length: n }, () => ({ track: rnd(), angle: rnd() }));
      wrong += Number(nearest(arm, reads).read !== soonest(arm, reads).read);
    }
    assert.ok(Math.abs(wrong / 40000 - measured.first[n]) < 0.01, `${n}: ${wrong / 40000}`);
  }
});

test('the rates in the figure are the simulated ones', () => {
  for (const [d, r] of Object.entries(RATES)) {
    assert.equal(r.nearest, Math.round(measured.rates[`nearest ${d}`].per_s));
    assert.equal(r.soonest, Math.round(measured.rates[`soonest ${d}`].per_s));
  }
});

test('the states that the text names', () => {
  const two = (words: string) => {
    const s = parse(words);
    const reads = waiting(s.depth);
    return [nearest(s.arm, reads), soonest(s.arm, reads)] as const;
  };
  const [n, s] = two('');
  assert.deepEqual([n.seek, n.total, s.seek, s.total].map((v) => +v.toFixed(1)), [4, 11.8, 5.7, 6.3]);
  // The nearest sector had gone by 0.6 ms before the arm got there.
  assert.equal((TURN - n.wait).toFixed(1), '0.6');
  const [early, first] = two('t1.3');
  assert.equal(early.read, first.read);
  assert.equal(early.read, n.read);
  assert.equal(early.total.toFixed(1), '4.1');
  const [a, b] = two('n1');
  assert.equal(a.read, b.read);
  assert.deepEqual(two('n64').map((v) => v.total.toFixed(1)), ['11.0', '3.9']);
});

test('any place and depth draws two marked reads at most, and bad words are ignored', () => {
  for (let i = 0; i < 300; i++) {
    const s = parse(`t${rnd() * 9} h${rnd() * 1.2 - 0.1} n${[1, 8, 64][i % 3]}`);
    const html = plot(s);
    assert.ok(!/NaN|undefined|Infinity/.test(html));
    assert.equal(html.match(/<circle class="soon"/g)?.length, 1);
  }
  assert.deepEqual(parse('what n7 tx'), START);
  assert.match(render(), /nearest, 11.8 ms/);
});
