import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DAY, HOUR, OPENING, RANGE, STEP, drag, hours, parse, play, simulate, verdict, type Outages, type State } from "./model.ts";
import { stairsHtml } from "./render.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

test("matches the independent Python run on every random outage schedule", () => {
  for (const { outages, run } of read("./reference.json") as { outages: Outages; run: { requests: [number, string, string | null, string | null][]; leases: [number, string][]; losses: number[] } }[]) {
    const mine = simulate(outages);
    assert.deepEqual(mine.tries.map((t) => [t.t, t.to === "server" ? "renew" : "rebind", t.by]), run.requests.map(([t, kind, , by]) => [t, kind, by]));
    assert.deepEqual(mine.leases.map((l) => [l.start, l.by]), run.leases.filter(([t]) => t < RANGE));
    assert.deepEqual(mine.gaps.map(([from]) => from), run.losses);
  }
});

// systemd-networkd, recorded. It starts T1 and T2 up to a second early or late,
// each on its own, and wakes a little after the time it set.
test("sends its Requests when the recorded client did", () => {
  const runs = read("../../../../../../../content/systems/networks/3-network/DHCP-experiments/runs.json");
  for (const name of Object.keys(runs).filter((n) => n !== "exchange")) {
    const { lease, down, back, messages } = runs[name] as { lease: number; down: number; back: number; messages: [number, string, string, string][] };
    const end = back + 60;
    const model = simulate({ A: [[down, back]], B: name.startsWith("second") ? [] : [[0, end]] }, Math.min(end, lease), lease);
    const seen = messages.filter(([t, type]) => type === "Request" && t > 1 && t < Math.min(end, lease));
    const want = model.tries;
    assert.equal(seen.length, want.length, name);
    seen.forEach(([t, , , to], i) => {
      assert.ok(Math.abs(t - want[i].t) < 1, `${name}: ${t} against ${want[i].t}`);
      assert.equal(to === "255.255.255.255", want[i].to === "anybody", name);
    });
  }
});

test("the shortest outage that takes the address away is half the lease, in one place", () => {
  const fatal: State[] = [];
  for (let from = 0; from < DAY; from += STEP)
    for (let to = from + STEP; to <= DAY + STEP; to += STEP) if (play({ from, to, second: false }).gaps.length) fatal.push({ from, to, second: false });
  const best = Math.min(...fatal.map((s) => s.to - s.from));
  assert.equal(best, DAY / 2);
  assert.deepEqual(fatal.filter((s) => s.to - s.from === best).map((s) => s.from), [12 * HOUR]);
  assert.ok(fatal.every((s) => s.from <= 12 * HOUR && s.to >= DAY));
});

test("a second server saves every lease", () => {
  for (let from = 0; from < RANGE; from += HOUR) for (let to = from + HOUR; to <= RANGE; to += HOUR) assert.equal(play({ from, to, second: true }).gaps.length, 0);
});

test("the opening, and what the text says of the states it sets", () => {
  assert.match(verdict(OPENING).why, /^2 Requests get no answer\. The next, after 18 h 45 min, renews the lease\.$/);
  assert.match(verdict(parse("1-11")).why, /No Request was due/);
  assert.equal(verdict(parse("12-24")).lost, true);
  assert.equal(verdict(parse("10-30")).lost, true);
  // The margin note on the shortest outage: the last try is 24 s before the end.
  assert.equal(Math.round(DAY - Math.max(...play(parse("12-24")).tries.filter((t) => t.lease === 0).map((t) => t.t))), 24);
  const second = parse("10-30 second");
  assert.equal(verdict(second).lost, false);
  assert.equal(play(second).tries.find((t) => t.by)!.t, 21 * HOUR);
});

test("a lost address is marked in the row of the lease that ran out", () => {
  const rows = (s: string) => stairsHtml(parse(s)).split('<div class="dl-row">').slice(1).map((r) => r.includes("address lost"));
  assert.deepEqual(rows("9-18"), [false, false, false, false]);
  assert.deepEqual(rows("12-24"), [true, false, false, false], "also when the server is back at that moment");
  assert.deepEqual(rows("10-30"), [true, false, false, false]);
  assert.deepEqual(rows("24-40"), [false, true, false, false], "the second lease runs out");
});

test("an outage can be neither turned round nor pushed off the end", () => {
  assert.deepEqual(drag(OPENING, "from", 40 * HOUR), { ...OPENING, from: OPENING.to - STEP });
  assert.deepEqual(drag(OPENING, "to", 0), { ...OPENING, to: OPENING.from + STEP });
  assert.equal(drag(OPENING, "all", 1e9).to, RANGE);
  assert.equal(drag(OPENING, "all", -1e9).from, 0);
  assert.equal(drag(OPENING, "all", NaN), OPENING);
  assert.equal(hours(0), "0 h");
  assert.equal(hours(19.875 * HOUR), "19 h 53 min");
});
