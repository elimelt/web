import assert from "node:assert/strict";
import { test } from "node:test";
import { END, LOGS, NOW, missing, play, run, type Fault, type Policy, type Seen, type Server, type World } from "./model.ts";

const line = (p: (number | null)[]) => p.map((n) => n ?? ".").join("");

test("the first two logs differ in S1's last pings and nowhere else", () => {
  const [a, b, c] = LOGS.map((l) => play(l, "none").pings.map((p) => line(p.slice(0, NOW))));
  assert.deepEqual(a, ["11112222..", "11........", "1111222222"]);
  assert.deepEqual(b, ["11111111..", "11........", "1111222222"]);
  assert.deepEqual(c, ["1111111110", "1111111111", "1111111111"]);
});

test("what each choice costs, as the text says", () => {
  const end = END - 1;
  const lost = (l: (typeof LOGS)[number], c: "promote" | "wait") => missing(play(l, c), end);
  assert.equal(lost("a", "promote"), 0);
  assert.equal(lost("a", "wait"), 0);
  assert.equal(lost("b", "wait"), 0);
  assert.equal(lost("c", "promote"), 0);
  // Promoting the backup that has no copy loses every key saved so far, and in
  // the end the old primary has lost them too.
  const b = play("b", "promote");
  assert.equal(missing(b, end), b.acknowledged[NOW - 2].length);
  assert.ok(b.acknowledged[NOW - 2].some((k) => b.holds[NOW - 2][0].has(k)));
  for (const s of [0, 2]) assert.ok(b.acknowledged[NOW - 2].every((k) => !b.holds[end][s].has(k)));
  // Keeping the restarted primary: its next ping is 1 and nearly every key is missing.
  const c = play("c", "wait");
  assert.equal(c.pings[0][NOW], 1);
  assert.equal(missing(c, end), c.acknowledged[NOW - 2].length);
});

test("while the backup is dead and no new one is ready, nothing is acknowledged", () => {
  for (const l of ["a", "b"] as const) {
    const r = play(l, "none");
    // Log A: nothing in seconds 3 to 5, as the text says, and a write again in second 6.
    assert.deepEqual(r.acks.slice(1, 6), [true, false, false, false, l === "a"]);
  }
});

// ---- Every schedule of two faults, under a view service that keeps to the rules and three that don't

/** Dead: two silent seconds, or a 0 since the view began. */
function watch({ pings, view }: Seen, since: number): boolean[] {
  return [0, 1, 2].map((s) => {
    const p = pings[s];
    const member = s === view.primary || s === view.backup;
    if (p.length >= 2 && p.at(-1) === null && p.at(-2) === null) return false;
    return !(member && p.slice(since).includes(0));
  });
}
function policy(breaks: "nothing" | "acknowledgement" | "old backup" | "zero"): Policy {
  let since = 0;
  return (seen) => {
    const { view, acked, pings } = seen;
    const alive = watch(seen, breaks === "zero" ? 1e9 : since);
    if (!acked && breaks !== "acknowledgement") return null;
    const idle = ([0, 1, 2] as Server[]).filter((s) => s !== view.primary && s !== view.backup && pings[s].at(-1) != null);
    let next = null;
    if (!alive[view.primary]) {
      const heir = breaks === "old backup" ? (idle[0] ?? null) : view.backup !== null && alive[view.backup] ? view.backup : null;
      if (heir !== null) next = { primary: heir, backup: idle.find((s) => s !== heir) ?? null };
    } else if (view.backup === null || !alive[view.backup]) {
      if (idle.length) next = { primary: view.primary, backup: idle[0] };
      else if (view.backup !== null) next = { primary: view.primary, backup: null };
    }
    if (next) since = pings[0].length;
    return next;
  };
}
function* schedules(): Generator<Fault[]> {
  const one: Fault[] = [];
  for (const server of [0, 1, 2] as const) for (let from = 2; from <= 11; from++) for (const len of [0, 1, 3, 99]) for (const restart of [false, true]) if (len || restart) one.push({ server, from, to: from + len - 1, restart });
  for (const a of one) for (const b of one) if (a.server < b.server) yield [a, b];
}
/** Schedules in which a primary served without a key acknowledged before, though a server of the view had them all until then. */
function losses(breaks: Parameters<typeof policy>[0]): { bad: number; all: number } {
  let bad = 0;
  let all = 0;
  for (const faults of schedules()) {
    for (const copyRate of [3, 20]) {
      const w: World = { seconds: 16, before: 8, copyRate, faults, overlooksZero: breaks === "zero" };
      const r = run(w, policy(breaks));
      all++;
      if (r.acks.some((ok, i) => ok && missing(r, i) > 0 && !r.intact.slice(0, i).includes(false))) bad++;
    }
  }
  return { bad, all };
}

test("no schedule of two faults loses an acknowledged write under the rules, and each broken rule loses some", () => {
  const got = (["nothing", "acknowledgement", "old backup", "zero"] as const).map(losses);
  assert.deepEqual(got.map((g) => g.bad), [0, 1104, 9168, 4612]);
  assert.equal(got[0].all, 29400);
});
