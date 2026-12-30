import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import runs from "../../../../../../../content/systems/operating-systems/virtualization/introspection-experiments/hide.json" with { type: "json" };
import { HIDDEN, PLACES, SAMPLED, SAMPLES, UNTOUCHED, accounts, edits, parse } from "./model.ts";
import { bodyHtml, sentence } from "./render.ts";

const lab = fileURLToPath(new URL("../../../../../../../content/systems/operating-systems/virtualization/introspection-experiments/", import.meta.url));

/** The listing on the page, run on the recorded words with the same changes. */
function printed(states: string[]): { pids: number[]; ended: boolean }[] {
  const changes = states.map((s) => [...edits(parse(s))].map(([a, w]) => [a.toString(16), w.toString(16)]));
  const code = `
import json, sys
from itertools import islice
sys.path.insert(0, sys.argv[1])
from outside import processes
d = json.load(open(sys.argv[1] + "words.json"))
base = {int(a, 16): int(w, 16) for a, w in d["words"].items()}
out = []
for changes in json.load(sys.stdin):
    words = base | {int(a, 16): int(w, 16) for a, w in changes}
    pids = [p for p, _, _ in islice(processes(words.__getitem__, int(d["cr3"], 16), int(d["init_task"], 16), d["offset"]), 100)]
    out.append(dict(pids=pids, ended=len(pids) < 100))
print(json.dumps(out))`;
  return JSON.parse(execFileSync("python3", ["-B", "-c", code, lab], { input: JSON.stringify(changes), encoding: "utf8", maxBuffer: 1 << 26 }));
}

test("the three states that a live guest went through give what was recorded there", () => {
  const live = runs[0];
  for (const [state, was] of [["12340 111", live.untouched], ["12300 111", live.unlinked], ["12300 110", live.unnumbered]] as const) {
    const a = accounts(parse(state));
    assert.deepEqual(a.host.pids, was.listed);
    // The ps that was asked is itself on its list; the recorded words are from before it started.
    assert.deepEqual(a.ps, was.ps.slice(0, -1));
    assert.ok(was.ps.at(-1)! > 52);
  }
});

test("every way to aim the arrows agrees with the printed Python", () => {
  const states = Array.from({ length: 3125 }, (_, i) => `${i.toString(5).padStart(5, "0")} 111`);
  const reference = printed(states);
  states.forEach((s, i) => {
    const a = accounts(parse(s));
    assert.equal(a.host.again === null, reference[i].ended, s);
    if (reference[i].ended) assert.deepEqual(a.host.pids, reference[i].pids, s);
    else assert.deepEqual(a.host.pids, reference[i].pids.slice(0, a.host.pids.length), s);
    assert.equal(a.ps.length, 46);
  });
});

test("slots", () => {
  assert.deepEqual(accounts(parse("12340 000")).ps.slice(-2), [42, 43]);
  assert.equal(accounts(parse("12340 101")).changed, 1);
  assert.equal(accounts(UNTOUCHED).changed, 0);
  assert.deepEqual(HIDDEN, parse("12300 110"));
  assert.throws(() => parse("12350 111"));
});

test("numbers in the text", () => {
  assert.equal(SAMPLED, 3000);
  assert.deepEqual([50, 51, 52, 1].map((p) => SAMPLES.get(p)), [1010, 984, 1000, 6]);
  const run = runs[0];
  assert.equal(PLACES[1].last - PLACES[1].first + 1, 43);
  assert.equal(run.target, 52);
  const orphan = (r: (typeof runs)[number], s: "unlinked" | "unnumbered") => Object.entries(r[s].tables).filter(([, [, owner]]) => owner === null);
  for (const r of runs) for (const s of ["unlinked", "unnumbered"] as const) assert.equal(orphan(r, s).length, 1);
  const table = orphan(run, "unnumbered")[0][0];
  assert.equal(orphan(run, "unlinked")[0][1][0] + orphan(run, "unnumbered")[0][1][0], 658);
  const all = runs.flatMap((r) => (["unlinked", "unnumbered"] as const).map((s) => orphan(r, s)[0][1][0] as number));
  assert.deepEqual([runs.length, Math.min(...all), Math.max(...all)], [4, 298, 354]);
  const pairs = run.paused_pairs as [string, number, string, number][];
  assert.equal(pairs.reduce((n, p) => n + p[3], 0), 600);
  const there = pairs.filter((p) => p[0] === table);
  assert.deepEqual(there.map((p) => [p[1], p[3]]), [[52, 186], [0, 27]]);
});

test("every state draws", () => {
  for (const s of ["12340 111", "12300 110", "12342 111", "00000 000", "44444 111", "04321 010"]) {
    const a = accounts(parse(s));
    assert.doesNotMatch(bodyHtml(parse(s), a, true) + sentence(a), /undefined|NaN/);
  }
  assert.match(sentence(accounts(parse("12300 111"))), /1 word changed.*45 processes, without 52.*lists all 46.*a page table/);
});
