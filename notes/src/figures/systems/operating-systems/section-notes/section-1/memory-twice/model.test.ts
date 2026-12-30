import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AFTER, BEFORE, CLASS, HELLO, recorded } from './model.ts';
import { render } from './render.ts';

const path = '../../../../../../../content/systems/operating-systems/section-notes/section-1-experiments/words.txt';
const session = recorded(readFileSync(new URL(path, import.meta.url), 'utf8'));

test('the drawing shows the addresses of the recorded session', () => {
  assert.deepEqual(session.before, BEFORE);
  assert.deepEqual(session.after, AFTER);
  assert.deepEqual(session.strings, { [HELLO]: 'hello', [CLASS]: 'class' });
});

test('only w is marked as changed, and only afterwards', () => {
  assert.equal(render(BEFORE, BEFORE).match(/mt-new/g), null);
  assert.equal(render(AFTER, BEFORE).match(/<rect class="mt-box mt-new"/g)?.length, 1);
});
