// The table in "Choosing the lease length". Thirty guests an hour, evenly spaced,
// for ten hours a day, each there for forty minutes. A guest's phone renews at
// half the lease and leaves without a word.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { simulate } from "../lease/model.ts";

const MIN = 60;
const PER_DAY = 300;

/** Minutes for which one guest's address is taken, from the lease model. */
function heldFor(lease: number, stay = 40): number {
  const renewed = simulate({ A: [], B: [] }, stay * MIN, lease * MIN).leases;
  return renewed.at(-1)!.start / MIN + lease;
}

/** Most addresses taken at any moment of the third week. */
function mostHeld(lease: number): number {
  const taken = heldFor(lease);
  const starts = Array.from({ length: 21 * PER_DAY }, (_, i) => Math.floor(i / PER_DAY) * 1440 + (i % PER_DAY) * 2);
  let most = 0;
  let first = 0;
  starts.forEach((t, i) => {
    while (starts[first] + taken <= t) first++;
    most = Math.max(most, i - first + 1);
  });
  return most;
}

test("the addresses a café needs, for each lease", () => {
  const text = readFileSync(new URL("../../../../../../../content/systems/networks/3-network/DHCP.mdx", import.meta.url), "utf8");
  const rows = [...text.matchAll(/^\| (\d+)(?: |&nbsp;)(minutes|hours?|days) \|.*\| ([\d,]+) \|$/gm)].map((m) => [Number(m[1]) * { m: 1, h: 60, d: 1440 }[m[2][0] as "m"]!, Number(m[3].replace(",", ""))]);
  assert.equal(rows.length, 5);
  for (const [lease, held] of rows) assert.equal(mostHeld(lease), held, `${lease} minutes`);
});

test("with a day's lease, 253 addresses are gone in the ninth hour", () => {
  const minutes = 253 * 2;
  assert.ok(minutes > 8 * 60 && minutes < 9 * 60);
});
