import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { mulberry32 } from "../AlohaChannel/model.ts";
import { FRAME, LIMIT, REACH, duel } from "./model.ts";
import { SEED, render, rowsHtml, verdict } from "./render.ts";

const file = new URL("../../../../../../../content/systems/networks/2-direct-links/multiple-access-harness/results.json", import.meta.url);
const table = JSON.parse(readFileSync(file, "utf8")).table;

/** Independent reference: sims.py's event loop for two stations, one transmission at a time. */
function events(seed: number, slots: number) {
  const rand = mulberry32(seed);
  const ready = [0, 0];
  const tries = [0, 0];
  const log: string[] = [];
  let now = 0;
  while (now < slots) {
    const start = Math.max(now, Math.min(...ready));
    const tx = [0, 1].filter((i) => Math.max(ready[i], now) < start + REACH);
    if (tx.length === 1) {
      now = start + FRAME;
      ready[tx[0]] = now;
      tries[tx[0]] = 0;
      log.push("AB"[tx[0]]);
      continue;
    }
    now = start + 1;
    log.push("*");
    for (const i of tx) {
      tries[i]++;
      if (tries[i] >= LIMIT) return { log: log.join(""), dropped: i };
      ready[i] = now + Math.floor(rand() * 2 ** Math.min(tries[i], 10));
    }
  }
  return { log: log.join(""), dropped: null };
}

test("rounds agree with an event-by-event simulation", () => {
  for (let s = 1; s <= 400; s++) {
    const want = events(s, 1e6);
    const d = duel(s, 1000);
    const got = d.rounds.map((r) => `*${"AB"[r.winner ?? 0].repeat(r.frames)}`).join("");
    assert.equal(`${got}*`, want.log, `seed ${s}`);
    assert.equal(d.dropped, want.dropped);
  }
});

test("in 80% of draws the first winner sends everything until the other's frame is thrown away", () => {
  const totals: number[] = [];
  const n = 20000;
  for (let s = 1; s <= n; s++) {
    const d = duel(s);
    if (d.dropped !== null && Math.min(...d.sent) === 0) totals.push(Math.max(...d.sent));
  }
  assert.ok(Math.abs(totals.length / n - 0.8) < 0.01, `${totals.length / n}`);
  const median = totals.sort((a, b) => a - b)[totals.length >> 1];
  assert.ok(Math.abs(median - 2700) < 60, `${median}`);
  const shown = duel(SEED);
  assert.equal(shown.sent[1], 0);
  assert.ok(Math.abs(shown.sent[0] - median) < 300);
});

test("the table in the note", () => {
  assert.deepEqual(
    table.map((r: any) => [r.n, Math.round(r.metcalfe_boggs * 100), Math.round(r.eff.mean * 1000) / 10, Math.round(r.mean_run.mean)]),
    [[2, 57, 99.4, 2250], [8, 46, 95.4, 275], [24, 44, 83.9, 49], [64, 44, 56.3, 6]],
  );
  const last = table.at(-1);
  assert.ok(Math.abs(last.drops_per_s.mean / (last.drops_per_s.mean + last.pps.mean) - 0.02) < 0.002);
});

test("markup: a row for each collision, bars that fit, a verdict for each ending", () => {
  assert.ok(render().includes(verdict(duel(SEED))));
  const ends = new Set<string>();
  for (let s = 1; s < 3000; s++) {
    const d = duel(s);
    const html = rowsHtml(d);
    assert.equal(html.split("<tr>").length - 1, d.rounds.length);
    for (const m of html.matchAll(/width:([\d.]+)%/g)) assert.ok(Number(m[1]) <= 100, m[1]);
    ends.add(d.dropped === null ? "both" : "AB"[d.dropped]);
  }
  assert.equal(ends.size, 3);
});
