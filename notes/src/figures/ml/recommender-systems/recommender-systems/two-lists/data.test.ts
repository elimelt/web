import assert from 'node:assert/strict';
import { test } from 'node:test';
import { percent, readers, render, short } from './render.ts';

test('one book is in list A of all three readers, and nothing in list B repeats', () => {
  for (const r of readers) assert.ok(r.filled.some(([t]) => t === 'The Complete Calvin and Hobbes'));
  const every = readers.flatMap((r) => r.every.map(([t]) => t));
  assert.equal(new Set(every).size, 15);
  assert.ok(readers.every((r) => r.every.every(([, share]) => share < 0.04)));
});

test('every book is drawn', () => {
  assert.equal(render().match(/class="rl-offer"/g)!.length, 30);
});

test('labels', () => {
  assert.equal(percent(0.636), '64%');
  assert.equal(percent(0.0153), '2%');
  assert.equal(percent(0.0066), 'under 1%');
  assert.equal(short('My Gospel: A Guide'), 'My Gospel: A Guide');
});
