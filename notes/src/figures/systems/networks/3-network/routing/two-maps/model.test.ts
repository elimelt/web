import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ABILENE, CHI_NYC, DEST, INF, LINKS, NAMES, WAS_NYC, neighbours, play, shortest, type Net, type Rule } from "./model.ts";
import { LAST, OPENING, RULES as FIGURE_RULES, at, parse, readout, story } from "./state.ts";
import { render, views } from "./render.ts";

const RULES: Rule[] = ["none", "split", "poison"];
const id = (name: string) => NAMES.indexOf(name);
const link = (a: string, b: string) => LINKS.findIndex(([x, y]) => (NAMES[x] === a && NAMES[y] === b) || (NAMES[x] === b && NAMES[y] === a));

test("distance vector agrees with the Python model round by round", () => {
  const file = new URL("../../../../../../../content/systems/networks/3-network/routing-experiments/figure_fixtures.json", import.meta.url);
  const { cases } = JSON.parse(readFileSync(file, "utf8")) as { cases: { adj: number[][]; dest: number; cut: [number, number]; rule: Rule; states: [number[], (number | null)[]][] }[] };
  assert.equal(cases.length, 456);
  for (const c of cases) {
    const links = c.adj.flatMap((l, u) => l.filter((v) => u < v).map((v): [number, number] => [u, v]));
    const net: Net = { n: c.adj.length, links, dest: c.dest };
    const cut = links.findIndex(([u, v]) => (u === c.cut[0] && v === c.cut[1]) || (v === c.cut[0] && u === c.cut[1]));
    const got = play(net, [cut], c.rule).vector;
    // The reference stops once ages are quiet too, so it may repeat its last state.
    c.states.forEach(([cost], t) => assert.deepEqual(at(got, t).cost, cost));
  }
});

test("both protocols settle on shortest paths, whatever is cut or repaired", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let trial = 0; trial < 400; trial++) {
    const toggles = Array.from({ length: 1 + random(7) }, () => random(LINKS.length));
    const down = new Set<number>();
    for (const i of toggles) if (!down.delete(i)) down.add(i);
    const truth = shortest(neighbours(ABILENE, down), DEST).cost;
    const s = play(ABILENE, toggles, RULES[trial % 3]);
    assert.ok(s.vector.length - 1 <= LAST && s.flood.length - 1 <= LAST, String(toggles));
    assert.deepEqual(s.vector.at(-1)!.cost, truth);
    assert.deepEqual(s.flood.at(-1)!.cost, truth);
    for (const m of [s.vector.at(-1)!, s.flood.at(-1)!]) assert.ok(m.fate.every((f) => f === "arrives" || f === "no route"));
  }
});

test("a report travels one hop a step", () => {
  LINKS.forEach(([a, b], i) => {
    const adj = neighbours(ABILENE, new Set([i]));
    const far = [shortest(adj, a).cost, shortest(adj, b).cost];
    play(ABILENE, [i], "none").flood.forEach((m, t) => m.told!.forEach((told, v) => assert.equal(told, Math.min(far[0][v], far[1][v]) <= t)));
  });
});

test("no history up to three changes long outruns the table", () => {
  const from = (toggles: number[], more: number) => {
    if (toggles.length) for (const rule of RULES) {
      const s = play(ABILENE, toggles, rule);
      assert.ok(s.vector.length - 1 <= LAST && s.flood.length - 1 <= LAST);
    }
    if (more) LINKS.forEach((_, i) => from([...toggles, i], more - 1));
  };
  from([], 3);
});

test("what the text says about New York's last link", () => {
  const [none, split, poison] = RULES.map((rule) => play(ABILENE, [CHI_NYC, WAS_NYC], rule));
  // Fourteen rounds under every rule, six at most for the reports.
  for (const s of [none, split, poison]) assert.equal(s.vector.length - 1, 14);
  assert.equal(none.flood.length - 1, 5);
  // Round 1: Washington believes 3 because Atlanta still says 2, through Washington.
  assert.equal(none.vector[0].cost[id("Atlanta")], 2);
  assert.equal(none.vector[0].hop[id("Atlanta")], id("Washington"));
  assert.equal(none.vector[1].cost[id("Washington")], 3);
  assert.equal(none.vector[1].hop[id("Washington")], id("Atlanta"));
  assert.equal(none.vector[2].cost[id("Atlanta")], 4);
  // The best claim in the network goes up by exactly one a round.
  none.vector.slice(0, 14).forEach((m, t) => assert.equal(Math.min(...m.cost.filter((_, v) => v !== DEST)), t + 2));
  // Round 4: every router sends in circles.
  assert.equal(none.vector[4].fate.filter((f) => f === "loops").length, 10);
  // Split horizon: nobody loops; round 3, Indianapolis takes Kansas City's 4, which came through Houston.
  assert.ok(split.vector.every((m) => !m.fate.includes("loops")));
  assert.equal(split.vector[2].cost[id("Kansas City")], 4);
  assert.equal(split.vector[2].hop[id("Kansas City")], id("Houston"));
  assert.equal(split.vector[2].cost[id("Indianapolis")], INF);
  assert.equal(split.vector[3].cost[id("Indianapolis")], 5);
  assert.equal(split.vector[3].hop[id("Indianapolis")], id("Kansas City"));
  // ... and the claim goes on to Atlanta and back to Houston, which had started it.
  assert.equal(split.vector[4].hop[id("Atlanta")], id("Indianapolis"));
  assert.equal(split.vector[4].cost[id("Atlanta")], 6);
  assert.equal(split.vector[5].hop[id("Houston")], id("Atlanta"));
  assert.equal(split.vector[5].cost[id("Houston")], 7);
  assert.deepEqual(split.vector.map((m) => m.cost), poison.vector.map((m) => m.cost));
});

test("the figure opens on what the first paragraph says", () => {
  const s = story(OPENING);
  assert.equal(s.vector[0].cost[id("Seattle")], 6);
  assert.equal(at(s.vector, OPENING.t).cost[id("Seattle")], 14);
  assert.ok([4, 12].every((t) => s.vector[t].fate[id("Seattle")] === "loops"));
  assert.ok(at(s.flood, OPENING.t).cost.every((c, v) => v === DEST || c === INF));
});

test("split horizon: round 13 still holds what the text counts, and the switch offers no rule that changes nothing", () => {
  const split = story(parse("cut=12.13 rule=split t=13", OPENING));
  assert.equal(split.vector[13].cost.filter((c) => c === 15).length, 8);
  assert.equal(split.vector[1].cost[id("Houston")], 3);
  assert.equal(split.vector[1].hop[id("Houston")], id("Atlanta"));
  const from = (toggles: number[], more: number) => {
    if (toggles.length) assert.deepEqual(play(ABILENE, toggles, "poison").vector, play(ABILENE, toggles, "split").vector);
    if (more) LINKS.forEach((_, i) => from([...toggles, i], more - 1));
  };
  from([], 3);
  const pictures = FIGURE_RULES.map(({ rule }) => JSON.stringify(story({ ...OPENING, rule }).vector));
  assert.equal(new Set(pictures).size, pictures.length);
});

test("what the text says about a cut that leaves a way round", () => {
  const s = play(ABILENE, [WAS_NYC], "none");
  const loops = (m: { fate: string[] }) => m.fate.flatMap((f, v) => (f === "loops" ? [NAMES[v]] : []));
  assert.deepEqual(loops(s.flood[0]), ["Sunnyvale", "Los Angeles", "Houston", "Atlanta", "Washington"]);
  assert.deepEqual(loops(s.flood[1]), []);
  assert.equal(s.flood[0].hop[id("Washington")], id("Atlanta"));
  assert.equal(s.flood[0].hop[id("Atlanta")], id("Washington"));
  assert.equal(s.vector.length - 1, 4);
});

test("states from the text, and the words over the maps", () => {
  const cut = link("Washington", "New York");
  assert.equal(cut, WAS_NYC);
  assert.deepEqual(parse("cut=13 rule=split t=3", OPENING), { toggles: [13], rule: "split", t: 3 });
  assert.deepEqual(parse("cut=99", OPENING), OPENING);
  assert.equal(parse("t=900", OPENING).t, LAST);
  assert.deepEqual(readout(OPENING, story(OPENING)), {
    vector: "Round 12: 10 routers forward into a loop.",
    flood: "Step 12, settled since 5: 10 routers have no route.",
  });
  assert.match(render(), /aria-pressed="true"/);
  assert.match(views(OPENING, true).event, /Last change: Washington – New York cut\. Cut before that: Chicago – New York\./);
});
