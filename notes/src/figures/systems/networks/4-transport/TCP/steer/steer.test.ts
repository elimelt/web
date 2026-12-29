// The packet model against a second simulator (tcp-lab/cwnd_reference.py), two
// published formulas, and the sentences of the note.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { C, FIRST_PATH, MAX_WINDOW, QUEUE, SECONDS, Sender, TICK, TRIP, cubic, newPath, rate, score, type Driver } from "./model.ts";
import { HOW, LONGEST, coach, render } from "./render.ts";

const ref = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/networks/4-transport/tcp-lab/steer_reference.json", import.meta.url), "utf8"));
const run = (d: Driver) => new Sender(d).run(SECONDS);
const near = (a: number, b: number, rel: number, what: string) => assert.ok(Math.abs(a - b) <= rel * b, `${what}: ${a} against ${b}`);

test("Reno and CUBIC deliver and lose what the second simulator says", () => {
  for (const x of ref.runs) {
    const s = run(x.algo);
    near(s.acked, x.delivered, 0.005, `${x.algo} delivered`);
    near(s.lost, x.lost, 0.02, `${x.algo} lost`);
    near(s.points.reduce((n, p) => n + p.window, 0) / s.points.length, x.mean_cwnd, 0.01, `${x.algo} mean window`);
  }
});

const steady = (d: Driver, every: number, seconds: number) => {
  const s = new Sender(d, () => 1e5, 1e5, every).run(seconds);
  const later = s.points.slice(s.points.length / 4);
  return { rate: later.reduce((n, p) => n + p.acked, 0) / (later.length * TICK), window: later.reduce((n, p) => n + p.window, 0) / later.length };
};

test("Reno with one loss in every 1/p packets gets sqrt(3 / 2p) per round trip", () => {
  // The formula has no round trip spent on repair, which small windows notice.
  for (const every of [2000, 10_000]) near(steady("reno", every, 1200).rate * TRIP, Math.sqrt(1.5 * every), 0.04, `1 in ${every}`);
});

test("CUBIC's mean window is RFC 9438's", () => {
  const every = 20_000;
  near(steady("cubic", every, 3000).window, ((C * 3.7) / (4 * 0.3)) ** 0.25 * TRIP ** 0.75 * every ** 0.75, 0.06, "mean window");
});

test("packets are neither made nor lost by the accounting", () => {
  for (const d of ["reno", "cubic"] as const) {
    const s = run(d);
    const left = s.sent - s.acked - s.lost;
    assert.ok(left >= 0 && left <= 551, `${left} left on the way`);
  }
});

const hand = (aims: [number, number][]) => {
  const s = new Sender("hand");
  aims.forEach(([from, aim], i) => {
    s.run(from);
    s.aim = aim;
    if (i === aims.length - 1) s.run(SECONDS);
  });
  return score(s);
};

test("by hand: the top of the drawing, and a careful driver", () => {
  const top = hand([[0, MAX_WINDOW]]);
  assert.ok(top.share > 0.985 && top.lost > 100_000);
  // Cuts a little late at 25 s, comes back a little late at 40 s.
  const good = hand([[0, 400], [25.5, 200], [41, 400]]);
  const reno = score(run("reno"));
  const cub = score(run("cubic"));
  assert.ok(good.share > reno.share && good.delay < reno.delay / 4 && good.delay < cub.delay / 4);
});

test("a window that lost everything recovers", () => {
  const s = new Sender("reno", (t) => (t < 5 ? 4000 : 4000), 1).run(20);
  assert.ok(s.acked > 100);
});

test("sentences in the note", () => {
  assert.deepEqual([24.9, 25, 40].map((t) => rate(FIRST_PATH)(t) * TRIP), [400, 200, 400]);
  // Reno climbs ten packets a second.
  const reno = run("reno").points;
  assert.ok(Math.abs(reno[589].window - reno[489].window - 100) < 3);
  // The link is free again at 40 s, and a minute in Reno still leaves room on it.
  assert.ok(reno.at(-1)!.window < 400 && run("cubic").points.at(-1)!.window > 400);
  const k = Math.cbrt((0.3 * 1000) / C);
  // CUBIC back at 1,000 packets: its curve, unless its estimate of Reno, 0.53 packets per round trip, is there first.
  const back = (rtt: number) => Math.min(k, (300 / ((3 * 0.3) / 1.7)) * rtt);
  assert.deepEqual([0.2, 0.1, 0.02].map((r) => Math.round(back(r))), [9, 9, 9]);
  assert.ok(back(0.01) < 6);
  assert.deepEqual([0.2, 0.02].map((r) => 500 * r), [100, 10]);
  assert.ok(Math.abs(k - 9.09) < 0.01 && Math.abs(cubic(0, k, 1000) - 700) < 1e-9);
  const mathis = (p: number, rtt: number) => (12_000 / rtt) * Math.sqrt(1.5 / p) / 1e6;
  near(mathis(1e-4, 0.04), 36.7, 0.002, "one in 10,000 at 40 ms");
  near(mathis(1e-2, 0.04), 3.67, 0.002, "one in 100 at 40 ms");
  // The climb in the text: W / 2 round trips at 3W / 4 packets carry 1 / p packets.
  const peak = Math.sqrt(8 / (3 * 1e-4));
  near((3 * peak) / 4, Math.sqrt(1.5 / 1e-4), 1e-9, "mean window");
});

test("paths the reader may get: they fit the drawing, and the top of it is always a bad idea", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 40; i++) {
    const p = newPath(random);
    assert.ok(p.full * TRIP + QUEUE <= MAX_WINDOW - 100 && p.low >= 1200 && p.from >= 15 && p.to <= 50, JSON.stringify(p));
    const s = new Sender("hand", rate(p));
    s.aim = MAX_WINDOW;
    s.run(SECONDS);
    assert.ok(s.lost > 50_000 && score(s).share > 0.98, `${s.lost}`);
    assert.ok(s.points.every((q) => q.trip <= LONGEST), "a round trip above the drawing");
    for (const d of ["reno", "cubic"] as const) assert.ok(score(new Sender(d, rate(p)).run(SECONDS)).share > 0.7);
  }
});

test("the driver is told how to steer until the first move", () => {
  const s = new Sender("hand").run(30);
  assert.equal(coach(false, s.points), HOW);
  assert.match(coach(true, s.points), /^Last round trip \d+ ms\. Nothing lost/);
});

test("the page before any script", () => {
  const html = render();
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  assert.match(html, /86%/);
  assert.match(html, /97%/);
});
