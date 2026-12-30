import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEPTHS, gain, px, py, SERIES } from './model.ts';
import { render } from './render.ts';

const file = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../../content/systems/operating-systems/storage-and-file-systems/io-experiments/${name}`, import.meta.url), 'utf8'));

test('the points are the recorded and simulated ones', () => {
  const [fio, disk] = [file('summary.json'), file('disk_orders.json')];
  DEPTHS.forEach((d, i) => {
    const f = fio[`randread-qd${d}`];
    assert.ok(Math.abs(SERIES[0].points[i].rate - f.iops.median) < 1);
    assert.ok(Math.abs(SERIES[0].points[i].ms * 1000 - f.lat_us.median) < 0.06);
    for (const [k, rule] of [[1, 'soonest'], [2, 'arrival']] as const) {
      const r = disk.rates[`${rule} ${d}`];
      assert.deepEqual(SERIES[k].points[i], { rate: r.per_s, ms: r.mean_ms });
    }
  });
});

test("Little's law: rate times time is the number waiting", () => {
  for (const s of SERIES) s.points.forEach((p, i) => assert.ok(Math.abs((p.rate * p.ms) / 1000 / DEPTHS[i] - 1) < 0.016, `${s.name} ${DEPTHS[i]}`));
});

test('what the text says about 64 waiting', () => {
  const [v, s, a] = SERIES.map((x) => gain(x, 6));
  assert.deepEqual([v.rate, s.rate, a.rate].map((x) => x.toFixed(1)), ['7.2', '2.9', '1.0']);
  assert.deepEqual([v.ms, s.ms, a.ms].map((x) => Math.round(x)), [9, 22, 64]);
});

test('everything is on the plane', () => {
  for (const s of SERIES) for (const p of s.points) for (const v of [px(p.ms), py(p.rate)]) assert.ok(v > 0 && v < 100);
  DEPTHS.forEach((_, i) => assert.ok(!/NaN|undefined/.test(render(i))));
});
