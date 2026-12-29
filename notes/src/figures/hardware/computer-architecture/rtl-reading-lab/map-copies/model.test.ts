import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOOM, copyBits, nameBits, tableBits, XIANGSHAN } from './model.ts';
import { PITCH, render } from './render.ts';

test('the products, worked by hand', () => {
  assert.equal(nameBits(52), 6);
  assert.equal(nameBits(128), 7);
  assert.equal(nameBits(224), 8);
  assert.equal(copyBits(BOOM.Small), 8 * 32 * 6);
  assert.equal(copyBits(BOOM.Giga), 4480);
  assert.equal(copyBits(XIANGSHAN), 1024);
  assert.equal(tableBits(XIANGSHAN.physical), 256);
});

test('both drawings hold one square per bit', () => {
  for (const svg of render().split('</svg>').slice(0, 2)) {
    const squares = [...svg.matchAll(/<rect class="mc-table[^"]*" [^>]*width="([\d.]+)" height="([\d.]+)"/g)]
      .reduce((n, [, w, h]) => n + Math.round(+w / PITCH) * Math.round(+h / PITCH), 0);
    assert.equal(squares, 4480 + 1024 + 256);
  }
});
