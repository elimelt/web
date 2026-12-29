import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LIAR, RECORDS, later, within } from "./model.ts";

const all = Array.from({ length: 32 }, (_, n) => RECORDS.map((_, i) => !((n >> i) & 1)));

test("a lookup goes wrong exactly when a record that covers it was believed", () => {
  for (const keep of all) {
    const [org, com, mail] = later(keep);
    assert.deepEqual([org.address, org.queries], ["203.0.113.91", keep[0] ? 0 : 1]);
    assert.equal(com.address === LIAR, keep[2] || keep[4]);
    assert.equal(com.queries, keep[4] ? 0 : keep[2] ? 1 : 5);
    assert.equal(mail.address === LIAR, keep[2]);
  }
});

test("the zone rule keeps what misleads nobody, and what Unbound keeps", () => {
  const keep = RECORDS.map((r) => within(r[0], "example.org."));
  assert.deepEqual(keep, [true, true, false, true, false]);
  assert.ok(later(keep).every((l) => l.address !== LIAR));
  const file = new URL("../../../../../../../content/systems/networks/5-application/DNS-experiments/unbound.json", import.meta.url);
  const cache = (JSON.parse(readFileSync(file, "utf8")).liar["cache after the liar's reply"] as string[]).map((l) => l.split("\t").toSpliced(1, 2).join(" "));
  RECORDS.forEach((r, i) => assert.equal(cache.includes(r.toSpliced(1, 1).join(" ")), keep[i], r.join(" ")));
});

test("the harm of each false record by itself, as the text has it", () => {
  const misled = (state: string) => later([...state].map((c) => c === "x")).filter((l) => l.address === LIAR).map((l) => l.name);
  assert.deepEqual(misled("xx.xx"), ["www.example.com."]);
  assert.deepEqual(misled("xxxx."), ["www.example.com.", "mail.example.com."]);
});
