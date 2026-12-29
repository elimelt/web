import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { bars, KINDS, load, RTTS, seconds, trips } from "./render.ts";

let up = import.meta.dirname;
while (!existsSync(path.join(up, "content"))) up = path.dirname(up);
const lab = path.join(up, "content/systems/networks/5-application/http-experiments");
const json = (f: string) => JSON.parse(readFileSync(path.join(lab, f), "utf8"));

test("draws the median run that was recorded", () => {
  const raw = json("waterfalls.json").paths;
  const summary = json("summary.json").results as { rtt_ms: number; rate_mbit: number; mode: string; k: number; median_ms: number }[];
  for (const rtt of RTTS) {
    for (const [kind] of KINDS) {
      const { ms, rows } = load(rtt, kind);
      const run = raw[`${rtt}-100`][kind];
      assert.equal(rows.length, 31);
      assert.deepEqual(rows.map((r) => r[5]).sort((a, b) => a - b), run.recs.map((r: number[]) => r[7]).sort((a: number, b: number) => a - b));
      assert.equal(rows.filter((r) => r[1] !== null).length, run.conns);
      assert.equal(ms, summary.find((s) => s.rtt_ms === Number(rtt) && s.rate_mbit === 100 && `${s.mode}-${s.k}` === kind)!.median_ms);
      assert.equal(Math.max(...rows.map((r) => r[0])) + 1, kind === "h2-1" ? 30 : Number(kind.slice(-1)));
      // Nothing in one lane overlaps.
      const lanes = new Map<number, number>();
      for (const [lane, open, , request, , end] of [...rows].sort((a, b) => a[3] - b[3])) {
        assert.ok((open ?? request) >= (lanes.get(lane) ?? 0) - 0.2, `${rtt} ${kind} lane ${lane}`);
        lanes.set(lane, end);
      }
    }
  }
});

test("the round trips the text gives", () => {
  const n = (rtt: "10" | "50" | "100") => KINDS.map(([k]) => Number.parseInt(trips(load(rtt, k).ms, rtt)));
  assert.deepEqual(n("100"), [94, 34, 18, 10, 8]);
  assert.deepEqual(n("50"), [94, 34, 18, 10, 8]);
  assert.deepEqual(n("10"), [99, 40, 20, 12, 11]);
  assert.match(bars("100", "h2-1"), /hl-recv/);
});

test("times the text gives are the figure's", () => {
  const ms = (rtt: "10" | "100") => KINDS.map(([k]) => seconds(load(rtt, k).ms));
  assert.deepEqual(ms("100"), ["9.39 s", "3.37 s", "1.82 s", "1.02 s", "814 ms"]);
  assert.deepEqual(ms("10"), ["990 ms", "395 ms", "198 ms", "118 ms", "109 ms"]);
});
