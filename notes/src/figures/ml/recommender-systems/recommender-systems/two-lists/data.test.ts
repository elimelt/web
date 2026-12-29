import assert from 'node:assert/strict';
import { test } from 'node:test';
import { percent, readers, short } from './render.ts';

test('one book opens list A of all three readers, and nothing in list B repeats', () => {
  assert.deepEqual(readers.map((r) => r.filled[0][0]), Array(3).fill('The Complete Calvin and Hobbes'));
  const every = readers.flatMap((r) => r.every.map(([t]) => t));
  assert.equal(new Set(every).size, 15);
  assert.ok(readers.every((r) => r.every.every(([, share]) => share < 0.03)));
});

test('labels', () => {
  assert.equal(percent(0.98), '98%');
  assert.equal(percent(0.0066), '0.7%');
  assert.equal(percent(0.0002), '0.02%');
  assert.equal(short('My Gospel: A Guide'), 'My Gospel: A Guide');
});
