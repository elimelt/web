import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { day, policy, VIEWS } from "./model.ts";

let up = import.meta.dirname;
while (!existsSync(path.join(up, "content"))) up = path.dirname(up);
const ref = JSON.parse(readFileSync(path.join(up, "content/systems/networks/5-application/http-experiments/freshness.json"), "utf8")) as { days: { field: string; change: number; views: [string, number][] }[] };

test("decides every view as http-cache-semantics does", () => {
  assert.ok(ref.days.length > 150);
  const wrong = ref.days.filter((d) => JSON.stringify(day(d.field, d.change).views.map((v) => [v.how, v.version])) !== JSON.stringify(d.views));
  assert.deepEqual(wrong.map((d) => `${d.field} @${d.change}`), []);
});

// Where that library departs from RFC 9111, by hand.
test("directives as the RFC reads them", () => {
  assert.equal(policy("MAX-AGE=600", 0).life, 10); // 5.2: names are case-insensitive
  assert.equal(policy("max-age=600, max-age=9000", 0).life, 10); // 4.2.1: the first one, or stale
  assert.equal(policy("max-age=3600, must-revalidate", 0).life, 60); // 5.2.2.2: only once it is stale
  assert.equal(policy("must-revalidate", 14400).life, 1440);
  assert.equal(policy('max-age="600"', 0).life, 10);
  assert.deepEqual(policy("", 14400), { stored: true, life: 1440, guessed: true });
  assert.equal(policy("no-store", 14400).stored, false);
});

test("the views the text counts", () => {
  const count = (f: string) => {
    const d = day(f, 720);
    const n = (h: string) => d.views.filter((v) => v.how === h).length;
    return [n("sent"), n("checked"), n("copy"), d.views.filter((v) => v.old).length, d.worst];
  };
  assert.equal(VIEWS.length, 15);
  assert.deepEqual(count(""), [1, 0, 14, 8, 450]);
  assert.deepEqual(count("max-age=31536000"), [1, 0, 14, 8, 450]);
  assert.deepEqual(count("max-age=3600"), [2, 7, 6, 2, 42]);
  assert.deepEqual(count("no-cache"), [2, 13, 0, 0, 0]);
  assert.deepEqual(count("no-store"), [15, 0, 0, 0, 0]);
});
