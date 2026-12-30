import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PLACES, START, port, status } from './model.ts';
import { render } from './render.ts';

const recorded = readFileSync(new URL('../../../../../../../content/reference/cheatsheets/java-spring-boot/running-experiments/precedence.txt', import.meta.url), 'utf8')
  .trim().split('\n').map((l) => l.split(' ').map(Number));

test('all 256 combinations give the port that Spring Boot gave', () => {
  assert.equal(recorded.length, 256);
  assert.equal(new Set(recorded.map(([set]) => set)).size, 256);
  for (const [set, got] of recorded) assert.equal(port(set), got, `set ${set}`);
});

test('exactly one place is used, unless none is read', () => {
  for (const [set, got] of recorded) {
    const wins = PLACES.filter((p) => status(set, p) === 'used');
    assert.deepEqual(wins.map((p) => p.port), got === 8080 ? [] : [got]);
  }
});

test('the first picture shows the file beside the jar overriding the profile file inside it', () => {
  assert.equal(port(START), 9003);
  assert.match(render(), /<b>9003<\/b>/);
});
