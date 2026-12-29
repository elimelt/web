import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filled, render } from './render.ts';

test('the corner is as full as the whole table, near enough', () => {
  assert.equal(filled.length, 11); // 5,976,479 of 534,240,000 is 11.2 in a thousand
  for (const [, , stars] of filled) assert.ok(stars >= 1 && stars <= 5);
});

test('every cell is drawn once in both readings', () => {
  assert.equal(render(false).match(/<circle/g)!.length, 989);
  assert.equal(render(false).match(/class="rc-full"/g)!.length, 11);
  assert.equal(render(true).match(/>0<\/text>/g)!.length, 989);
  assert.equal(render(true).match(/>1<\/text>/g)!.length, 11);
});
