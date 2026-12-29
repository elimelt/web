import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LOG } from "../flights.ts";
import { count, hash, shuffle, type Setup } from "./model.ts";

const AWK = new URL("../../../../../../../content/systems/databases/derived-data/ch10-batch-processing-experiments/partition.awk", import.meta.url);
const KEYS = LOG.map((l) => l.split(" ")[6]);

test("lines go where partition.awk, the file printed in the note, sends them", () => {
  const keys = [...new Set(KEYS)];
  const program = readFileSync(AWK, "utf8").replace(/\{ print > .*/, "{ print hash($0) % R }");
  for (const R of [3, 4, 7]) {
    const out = execFileSync("awk", ["-v", `R=${R}`, program], { input: keys.join("\n") + "\n" }).toString().trim().split("\n");
    assert.deepEqual(out.map(Number), keys.map((k) => hash(k) % R));
  }
});

const all: Setup[] = (["hash", "turn"] as const).flatMap((by) => [false, true].flatMap((early) => (["count", "add"] as const).map((end) => ({ by, early, end }))));

test("a count is right exactly when equal keys meet and early counts are added", () => {
  const truth = count(KEYS);
  for (const s of all) {
    const o = shuffle(KEYS, s);
    const printed = o.rows.flat();
    const right = printed.length === truth.size && printed.every((r) => r.n === truth.get(r.key));
    assert.equal(right, o.wrong === 0);
    assert.equal(right, s.by === "hash" && (!s.early || s.end === "add"), JSON.stringify(s));
  }
});

test("the claims in the text", () => {
  assert.equal(shuffle(KEYS, { by: "hash", early: false, end: "count" }).sent, 24);
  assert.equal(shuffle(KEYS, { by: "hash", early: true, end: "add" }).sent, 22);
  const got = shuffle(KEYS, { by: "hash", early: false, end: "count" }).files;
  assert.deepEqual([0, 1, 2].map((r) => got.reduce((a, f) => a + f[r].length, 0)), [13, 6, 5]);
  const atl = shuffle(KEYS, { by: "hash", early: true, end: "count" }).rows.flat().find((r) => r.key === "ATL")!;
  assert.equal(atl.n, 2);
  const turn = shuffle(KEYS, { by: "turn", early: false, end: "count" });
  assert.deepEqual(turn.files.map((f) => f.map((x) => x.length)), [[3, 3, 2], [3, 3, 2], [3, 3, 2]]);
});
