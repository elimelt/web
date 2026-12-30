import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AFTER, WAYS, run, type Arrival, type Restore, type Way } from "./model.ts";
import { lane, sentence } from "./render.ts";

interface Row { way: Way; restore: Restore | "store"; arrives: Arrival; lands: number | null; stops: number }
const file = new URL("../../../../../../../content/systems/operating-systems/virtualization/overview-experiments/ways.jsonl", import.meta.url);
const rows: Row[] = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const arrivals: Arrival[] = [null, 0, 1, 2, 3, 4, 5, 6];
const restores: Restore[] = ["popf", "sti"];

test("every case matches the recording", () => {
  assert.equal(rows.length, 56);
  for (const r of rows) {
    // Under Xen the guest's source never held either instruction.
    for (const restore of r.restore === "store" ? restores : [r.restore]) {
      const got = run(r.way, restore, r.arrives);
      assert.deepEqual([got.heard, got.entries.length], [r.lands, r.stops], JSON.stringify(r));
    }
  }
});

test("the bare machine delivers at once with the flag on, and after the section with it off", () => {
  for (const r of restores) for (const a of arrivals) {
    const { heard, entries } = run("bare", r, a);
    assert.equal(heard, a === null ? null : a <= 2 ? a : AFTER);
    assert.equal(entries.length, 0);
  }
});

test("only trap-and-emulate with popf differs from the bare machine", () => {
  for (const w of WAYS) for (const r of restores) for (const a of arrivals) {
    const same = run(w, r, a).heard === run("bare", r, a).heard;
    assert.equal(same, !(w === "trap" && r === "popf" && a !== null && a > 2), `${w} ${r} ${a}`);
  }
});

test("a lane draws as many orange marks as the hypervisor has entries, and the sentence agrees", () => {
  for (const w of WAYS) for (const r of restores) for (const a of arrivals) {
    const html = lane(w, r, a);
    assert.equal(html.match(/vf-in|vf-enters/g)?.length ?? 0, run(w, r, a).entries.length, `${w} ${r} ${a}`);
    assert.equal(html.includes(">never<"), /never handled/.test(sentence(r, a)) && w === "trap");
  }
});
