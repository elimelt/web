import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COLUMNS, REQUEST } from './render.ts';

const experiments = new URL('../../../../../../../content/reference/cheatsheets/java-spring-boot/reference-experiments/', import.meta.url);
const source = readFileSync(new URL('ReviewController.java', experiments), 'utf8');
const readers = REQUEST.flatMap((l) => (l.readers ?? []).map((r) => ({ ...r, text: l.text })));

test('every label is in the controller that was run, spelled the same', () => {
  for (const r of readers) if (r.label) assert.ok(source.includes([r.label, r.java].filter(Boolean).join(' ')), r.label);
});

test('and every annotated parameter of the controller is in the drawing', () => {
  const params = source.slice(source.indexOf('Review add(')).split('{')[0].match(/@\w+(\("[^"]*"\))? \w+ \w+/g)!;
  assert.equal(params.length, 5);
  for (const p of params) assert.ok(readers.some((r) => `${r.label} ${r.java}`.endsWith(p)), p);
});

test('each line starts at the part it names', () => {
  const at = (label: string) => { const r = readers.find((x) => x.label?.startsWith(label))!; return r.text.slice(r.at); };
  assert.match(at('@PostMapping'), /^POST/);
  assert.match(at('@RequestMapping'), /^books/);
  assert.match(at('@PathVariable'), /^7/);
  assert.match(at('@RequestParam'), /^notify/);
  assert.match(at('@CookieValue'), /^user/);
});

test('everything fits the width of the drawing', () => {
  for (const r of readers) assert.ok(r.at + 3 + [r.label ?? r.words, r.java].filter(Boolean).join(' ').length <= COLUMNS);
});
