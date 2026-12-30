import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEMAND, NEIGHBOURS, OWNER, UPLINK, better, mayTell, offers, outcome, relation, right, settle, type Neighbour, type Net, type Path, type Source } from "./model.ts";
import { bands, effect, mapHtml, money, rowsHtml, totalHtml } from "./render.ts";

const data = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/networks/3-network/BGP-experiments/results/offers.json", import.meta.url), "utf8"));
const SOURCES: Source[] = ["A", "P", "C"];
const states = SOURCES.flatMap((source) => {
  const others = NEIGHBOURS.filter((n) => n !== source);
  return Array.from({ length: 8 }, (_, m) => ({ source, told: others.filter((_, i) => (m >> i) & 1) }));
});

test("every state ends on the routes that GoBGP ends on", () => {
  assert.equal(data.states.length, states.length);
  for (const { source, told, uses } of data.states) assert.deepEqual(settle(source, told).uses, uses, `${source} ${told}`);
});

test("the printed policy tells exactly the neighbours the rule names, and without its export half tells them all", () => {
  for (const { source, policy, uses } of data.config) {
    if (policy === "as printed" && source !== "you") assert.deepEqual(uses, settle(source, right(source)).uses, source);
    if (policy === "no export policy" || policy === "line deleted") assert.deepEqual(uses, settle(source, NEIGHBOURS).uses, source);
  }
  assert.ok(data.config.some((c: { policy: string }) => c.policy === "line deleted"));
  const own = data.config.find((c: { source: string }) => c.source === "you").uses;
  for (const n of NEIGHBOURS) assert.deepEqual(own[n], ["you"], "your own prefix reaches every neighbour");
  const forged = data.config.find((c: { policy: string }) => c.policy === "forged tag").uses;
  assert.deepEqual(forged.C, ["you", "A"]);
  for (const n of ["B", "P"]) assert.ok(!forged[n].includes("you"), "a provider can't use your tag");
  const run = (policy: string) => data.config.find((c: { policy: string }) => c.policy === policy).uses;
  const untagged = run("own prefix without the tag");
  assert.deepEqual(untagged.C, ["you"]);
  for (const n of ["A", "B", "P", "E", "X", "Z"]) assert.equal(untagged[n], null, "without the tag only C hears of your own prefix");
  const claimed = run("C claims X's prefix");
  for (const n of ["you", "B", "P"] as const) assert.deepEqual(claimed[n], settle("A", ["C"]).uses[n], "C can't claim X's prefix");
});

test("the result is stable: nobody is offered anything better than what they use", () => {
  for (const { source, told } of states) {
    const w = settle(source, told);
    for (const n of Object.keys(w.uses) as Net[]) {
      if (n === OWNER[source]) continue;
      const all = offers(w, n);
      if (!w.uses[n]) assert.equal(all.length, 0);
      else {
        assert.ok(all.some((p) => p.join() === w.uses[n]!.join()));
        for (const p of all) assert.ok(p.join() === w.uses[n]!.join() || better(n, w.uses[n] as Path, p));
      }
    }
  }
});

test("the rule: exactly the told neighbours it forbids bring traffic no customer pays for", () => {
  for (const { source, told } of states) {
    const o = outcome(source, told);
    for (const n of told) {
      assert.ok(o.enters[n] > 0, `${n} takes the offer`);
      const paid = relation("you", n) === "customer" || relation("you", source) === "customer";
      assert.equal(paid, mayTell(relation("you", source), relation("you", n)!));
      assert.equal(money(n, source).includes("no customer pays N"), !paid);
    }
    assert.equal(o.through - o.paidFor, told.filter((n) => !right(source).includes(n)).reduce((s, n) => s + o.enters[n], 0));
  }
});

test("no traffic is lost or doubled between the model and the map", () => {
  for (const { source, told } of states) {
    const o = outcome(source, told);
    const into = bands(o).filter((b) => b.to === OWNER[source]).reduce((s, b) => s + b.amount, 0);
    const sent = (Object.entries(DEMAND[source]) as [Net, number][]).filter(([n]) => o.uses[n]).reduce((s, [, x]) => s + x, 0);
    assert.equal(into, sent);
    const enter = bands(o).filter((b) => b.to === "you").reduce((s, b) => s + b.amount, 0);
    assert.equal(enter, o.through);
    for (const html of [mapHtml(o), rowsHtml(o, true), totalHtml(o), ...told.map((n) => effect(o, n))]) assert.doesNotMatch(html, /undefined|NaN|null/);
  }
});

test("the text's numbers", () => {
  const o = outcome("A", ["B", "C"] as Neighbour[]);
  assert.equal(o.through, 42);
  assert.equal(o.paidFor, 2);
  assert.deepEqual(o.uses.B, ["you", "A", "X"]);
  assert.deepEqual(settle("A", ["C"]).uses.B, ["A", "X"]);
  assert.deepEqual(right("A"), ["C"]);
  assert.deepEqual(right("P"), ["C"]);
  assert.deepEqual(right("C"), ["A", "B", "P"]);
});

test("the map names every network, and says so when a link is too small", () => {
  for (const { source, told } of states) {
    const o = outcome(source, told);
    if (source !== "C") assert.match(mapHtml(o), new RegExp(`${source}’s customer`));
    const over = (source === "A" && o.through > UPLINK) || o.enters.A > UPLINK || o.enters.B > UPLINK;
    assert.equal(totalHtml(o).includes("the rest is lost"), over, `${source} ${told}`);
  }
});
