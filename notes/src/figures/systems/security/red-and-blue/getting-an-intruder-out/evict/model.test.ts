import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { HOURS, parse, run, RULES, start, sum, type Act, type Rules } from "./model.ts";
import { render } from "./render.ts";

const root = new URL("../../../../../../../content/systems/security/red-and-blue/", import.meta.url);
const note = readFileSync(new URL("getting-an-intruder-out.mdx", root), "utf8");

const plans: Act[][] = Array.from({ length: 1 << HOURS }, (_, i) =>
  i.toString(2).padStart(HOURS, "0").split("").map((b) => (b === "1" ? "C" : "L")));

/** The same rules once more, with counters in place of a list of things. */
function count(plan: Act[], { hidden, pause, hours }: Rules) {
  let [known, unknown, inside, wrecked, out] = [1, hidden, 0, 0, 0];
  let from = 0; // the first hour in which wrecking goes on
  for (let h = 0; h < hours; h++) {
    if (known + unknown === 0) break;
    inside++;
    if (h >= from) wrecked++;
    if (plan[h] === "L") {
      if (unknown > 0) [known, unknown] = [known + 1, unknown - 1];
    } else if (known > 0) {
      known = 0;
      if (unknown > 0) unknown++;
      else out = h + 1;
      from = h + 1 + pause;
    }
  }
  return { out: out || null, left: known + unknown, gb: inside * 10, machines: Math.min(60, wrecked * 5) };
}

test("a second model agrees on all 4,096 plans, under other rates too", () => {
  for (const hidden of [1, 3, 5]) for (const pause of [0, 1, 3]) {
    const rules = { ...RULES, hidden, pause };
    for (const p of plans) assert.deepEqual(sum(p, rules), count(p, rules), p.join(""));
  }
});

test("the claims about all plans", () => {
  const all = plans.map((p) => ({ p: p.join(""), ...sum(p) }));
  const gb = Math.min(...all.map((x) => x.gb));
  const machines = Math.min(...all.map((x) => x.machines));
  assert.deepEqual([gb, machines], [40, 5]);
  assert.ok(all.filter((x) => x.gb === gb).every((x) => x.p.startsWith("LLLC")));
  assert.ok(all.filter((x) => x.machines === machines).every((x) => x.p.startsWith("C")));
  // Of the plans that lose no more than one hour of wrecking, the quickest way out.
  const quickest = Math.min(...all.filter((x) => x.machines === machines && x.out).map((x) => x.out!));
  assert.equal(quickest, 10);
});

test("where the choice turns", () => {
  for (const hidden of [1, 2, 3, 4, 5]) for (const pause of [0, 1, 2, 3, 4, 5]) {
    const rules = { ...RULES, hidden, pause };
    const least = (first: Act, k: "gb" | "machines") => Math.min(...plans.filter((p) => p[0] === first).map((p) => sum(p, rules)[k]));
    assert.ok(least("L", "gb") < least("C", "gb"), "copying: always look first");
    if (pause >= 2) assert.ok(least("C", "machines") < least("L", "machines"));
    else assert.ok(least("L", "machines") <= least("C", "machines"));
  }
});

test("the states that the text describes", () => {
  const is = (text: string) => sum(parse(text)!);
  assert.deepEqual(sum(start), { out: null, left: 4, gb: 120, machines: 5 });
  assert.deepEqual(is("LLLC"), { out: 4, left: 0, gb: 40, machines: 20 });
  assert.deepEqual(is("LLCLLC"), { out: 6, left: 0, gb: 60, machines: 15 });
  assert.deepEqual(is("CLLCLLCLLC"), { out: 10, left: 0, gb: 100, machines: 5 });
});

test("every phrase in the note names a state", () => {
  const states = [...note.matchAll(/<Try on="evict" do="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(states.length >= 3);
  for (const s of states) assert.ok(parse(s), s);
  for (const s of ["", "X", "L".repeat(13)]) assert.equal(parse(s), null);
});

test("no plan runs out of columns, and every plan draws", () => {
  for (const p of plans) {
    assert.ok(Math.max(...run(p).flatMap((h) => h.holds.map((x) => x.id))) < 10);
    assert.ok(!/undefined|NaN/.test(render(p)));
  }
  assert.equal((render(start, true).match(/ disabled/g) ?? []).length, HOURS);
  assert.ok(!render(start).includes(" disabled"));
});

test("the table of repairs is the script's output", () => {
  const lines = readFileSync(new URL("getting-an-intruder-out-experiments/still_works.txt", root), "utf8").trim().split("\n").slice(2);
  const held = ["password", "session", "key", "token", "added account"];
  const says = lines.map((l) => {
    const marks = l.slice(28).trim().split(/\s+/);
    assert.equal(marks.length, held.length);
    return held.filter((_, i) => marks[i] === "works").join(", ") || "nothing";
  });
  const rows = note.split("| Repair |")[1].split("\n\n")[0].split("\n").slice(2).map((r) => r.split("|")[2].trim());
  assert.equal(rows.length, 8);
  assert.deepEqual(rows, says);
});

test("scripts that the note links are there", () => {
  for (const [, f] of note.matchAll(/\]\((getting-an-intruder-out-experiments\/[^)]+)\)/g)) assert.ok(existsSync(new URL(f, root)), f);
});
