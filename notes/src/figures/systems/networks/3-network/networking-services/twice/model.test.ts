import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FLOWS, ROUTERS, added, count, dropped, follow, play, rerouted, route, stale, step, type Net } from "./model.ts";
import { OPENING, parts, render, said, view } from "./render.ts";

const FIXTURES = new URL("../../../../../../../content/systems/networks/3-network/networking-services-experiments/figure_fixtures.json", import.meta.url);

const shape = (net: Net) => ({
  datagrams: Object.fromEntries(FLOWS.map((f) => [f, route(net, f).arrives])),
  circuits: Object.fromEntries(FLOWS.map((f) => [f, follow(net, f).arrives])),
  dg: Object.fromEntries(ROUTERS.map((r) => [r, Object.fromEntries([...net.routes[r]].sort())])),
  vc: Object.fromEntries(ROUTERS.map((r) => [r, net.rows[r].map((x) => JSON.stringify([x.from, x.label, x.to, x.next])).sort()])),
});

test("the same tables and the same deliveries as the Python network, after every script", () => {
  const cases = JSON.parse(readFileSync(FIXTURES, "utf8"));
  assert.ok(cases.length > 200);
  for (const { script, vc, ...rest } of cases) {
    const want = { ...rest, vc: Object.fromEntries(Object.entries(vc as Record<string, unknown[]>).map(([r, rows]) => [r, rows.map((x) => JSON.stringify(x)).sort()])) };
    assert.deepEqual(shape(play(script)), want, script);
  }
});

test("what the note says about R2", () => {
  const net = play("");
  assert.deepEqual(count(net), { routes: 16, rows: 9 });
  const off = step(net, "off R2");
  assert.deepEqual(ROUTERS.map((r) => rerouted(net, off, r).length), [2, 0, 0, 2]);
  assert.deepEqual(ROUTERS.map((r) => added(net, off, r).length), [0, 0, 0, 0]);
  const on = step(off, "on R2");
  assert.equal(rerouted(off, on, "R2").length, 4);
  assert.equal(on.rows.R2.length, 0);
  assert.equal(FLOWS.filter((f) => follow(on, f).arrives).length, 1);
  const again = step(on, "call");
  assert.ok(FLOWS.every((f) => follow(again, f).arrives));
  // The other choice: without R2 a new circuit goes by R3, which hears of it for the first time.
  assert.equal(added(off, step(off, "call"), "R3").length, 2);
});

test("a host's only router takes the host with it, in both networks", () => {
  const off = play("off R1");
  assert.ok(FLOWS.every((f) => !route(off, f).arrives && !follow(off, f).arrives));
  assert.ok(FLOWS.every((f) => route(play("off R1, on R1"), f).arrives && !follow(play("off R1, on R1"), f).arrives));
  assert.equal(dropped(play(""), off, "R4").length, 2);
});

test("the figure is finished before any script runs", () => {
  const html = render();
  assert.equal(OPENING, "off R2, on R2");
  assert.match(html, /All three conversations get through\. R2 started empty and has 4 rows again/);
  assert.match(html, /One of the conversations gets through\. R2 started empty and stays empty/);
  assert.match(html, /16 rows/);
  assert.match(html, /7 rows, 4 of broken circuits</);
  assert.equal((html.match(/<svg/g) ?? []).length, 2);
  assert.ok(!html.includes("undefined"));
});

test("what the captions say once R2 is off, and on again", () => {
  const off = parts(view("off R2"));
  assert.equal(off["datagram-say"], "All three conversations get through. R1 and R4 changed 2 rows each.");
  assert.equal(off["circuit-say"], "One of the conversations gets through. R2 lost 2 rows. No other row changed.");
  assert.equal(parts(view(""))["circuit-count"], "9 rows");
  assert.equal(off["circuit-count"], "7 rows, 4 of broken circuits");
  assert.deepEqual(ROUTERS.map((r) => stale(play("off R2, on R2"), r).length), [2, 0, 0, 2]);
  assert.equal(parts(view("off R2, on R2, call"))["circuit-count"], "9 rows");
});

test("setting up writes three rows for each circuit, even when the old labels are free again", () => {
  const says = (script: string) => parts(view(script))["circuit-say"];
  assert.match(says("off R2, on R2, call"), /wrote 6 rows/);
  // The labels after the second set-up are those of the first.
  assert.match(says("off R1, on R1, call, off R3, on R3, call"), /wrote 3 rows/);
  for (const r of ROUTERS)
    for (const again of ROUTERS) {
      const before = play(`off ${r}, on ${r}, call, off ${again}, on ${again}`);
      const dead = FLOWS.filter((f) => !follow(before, f).arrives).length;
      const now = step(before, "call");
      assert.equal(ROUTERS.reduce((s, x) => s + added(before, now, x).length, 0), 3 * dead);
    }
});
