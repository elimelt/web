import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../pages/static/find.json.ts";
import { match, type Known } from "./find.ts";

const rows: string[][] = await GET().json();
const list: Known[] = rows.map(([url, title, where, about, other, light, dark]) => ({ url, title, where, about, other, light, dark }));
const top = (q: string, n = 3) => match(q, list).slice(0, n).map((k) => k.url);

test("a note is found by the words a reader would use for it", () => {
  assert.ok(top("cache eviction").includes("/ml/serving-systems/cache-eviction"));
  assert.ok(top("prefix cach", 1).includes("/ml/serving-systems/prefix-caching"));
  assert.ok(top("tcp", 2).includes("/systems/networks/4-transport/tcp"));
  assert.ok(top("bloom", 1)[0].endsWith("bloom-filters"));
  assert.ok(top("networks", 1).includes("/systems/networks/"));
});

test("nothing is found for nothing, and nonsense finds nothing", () => {
  assert.deepEqual(match("  ", list), []);
  assert.deepEqual(match("qqzzv", list), []);
});

test("no hidden note can be found", () => {
  assert.ok(!list.some((n) => /^\/(thoughts|reference\/slides)\//.test(n.url)));
});
