import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { at, STEPS } from "./model.ts";
import { render } from "./render.ts";

const note = readFileSync(new URL("../../../../../../../content/systems/security/red-and-blue/stages-of-an-intrusion.mdx", import.meta.url), "utf8");

test("days between the reported dates, counted on a calendar", () => {
  const month = { 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31 } as Record<number, number>;
  const walk = (m: number, d: number) => {
    let n = 0;
    for (let mm = 3, dd = 7; mm !== m || dd !== d; n++) if (++dd > month[mm]) [mm, dd] = [mm + 1, 1];
    return n;
  };
  assert.equal(at("entry"), walk(5, 13));
  assert.equal(at("noticed"), walk(7, 29));
  assert.equal(at("told"), walk(9, 7));
  assert.deepEqual([at("entry"), at("noticed") - at("entry"), at("told") - at("noticed"), at("told")], [67, 77, 40, 184]);
  assert.ok(note.includes("by March 11, 63 days before the entry"));
  assert.equal(at("entry") - walk(3, 11), 63);
});

test("seven rows, with the days to scale", () => {
  const html = render();
  assert.equal(STEPS.length, 7);
  assert.equal(html.match(/<li class="step/g)?.length, 7);
  assert.deepEqual([...html.matchAll(/<small>(\d+) days/g)].map((m) => m[1]), ["67", "77", "40"]);
  assert.doesNotMatch(html, /undefined|NaN/);
});
