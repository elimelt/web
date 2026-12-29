// Checked against a separate computation: every path, one by one.
import assert from "node:assert/strict";
import test from "node:test";
import { CRITICAL, EXAMPLE, NETLIST, SHORTEST, analyze, type Node, type Params } from "./model.ts";
import { render } from "./render.ts";

const near = (a: number, b: number, what = "") => assert.ok(Math.abs(a - b) < 1e-9, `${what} ${a} is not ${b}`);

/** Slack at every node as the worst slack of any path through it. */
function byPaths(nodes: Node[], p: Params) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const paths: string[][] = [];
  const walk = (id: string, tail: string[]) => {
    const n = byId.get(id)!;
    if (n.kind === "launch") paths.push([id, ...tail]);
    for (const f of n.fanin) walk(f, [id, ...tail]);
  };
  for (const n of nodes) if (n.kind === "capture") walk(n.id, []);
  const sum = (path: string[], k: "dmax" | "dmin") => path.reduce((s, id) => s + byId.get(id)![k], p.clockToQ);
  return { paths, sum, at: (id: string) => {
    const mine = paths.filter((x) => x.includes(id));
    return {
      slack: Math.min(...mine.map((x) => p.period + p.skew - p.setup - sum(x, "dmax"))),
      holdSlack: Math.min(...mine.map((x) => sum(x, "dmin") - p.skew - p.hold)),
    };
  } };
}

test("slack at a node is the worst slack of any path through it", () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 200; i++) {
    const nodes = NETLIST.map((n) => (n.kind === "gate" ? { ...n, dmin: rnd() * 2, dmax: 2 + rnd() * 2 } : n));
    const p = i ? { period: 4 + rnd() * 10, skew: rnd() - 0.5, setup: rnd() * 2, hold: rnd() * 2, clockToQ: rnd() } : EXAMPLE;
    const used = i ? nodes : NETLIST;
    const t = analyze(used, p);
    const all = byPaths(used, p);
    for (const n of used) {
      near(t[n.id].slack, all.at(n.id).slack, n.id);
      near(t[n.id].holdSlack, all.at(n.id).holdSlack, n.id);
    }
  }
});

test("the marked paths are the longest and the shortest of eight", () => {
  const { paths, sum } = byPaths(NETLIST, EXAMPLE);
  assert.equal(paths.length, 8);
  near(sum(CRITICAL, "dmax"), Math.max(...paths.map((x) => sum(x, "dmax"))));
  near(sum(SHORTEST, "dmin"), Math.min(...paths.map((x) => sum(x, "dmin"))));
  near(sum(CRITICAL, "dmax"), 7);
  near(sum(SHORTEST, "dmin"), 1.3);
});

test("the numbers in the text", () => {
  const t = analyze(NETLIST, EXAMPLE);
  near(t.g2.latest, 3);
  near(t.g2.required, 4);
  near(t.g2.slack, 1);
  near(t.Q2.slack, 5);
  near(t.Q1.slack, 1);
  near(t.Q3.holdSlack, -0.2);
  near(t.R3.slack, 1);
  near(t.R3.holdSlack, -0.2);
  near(t.b1.slack, 6.6);
  const fast = analyze(NETLIST, { ...EXAMPLE, period: 8.5 });
  near(fast.Q1.slack, -0.5);
  const late = analyze(NETLIST, { ...EXAMPLE, period: 8.5, skew: 0.6 });
  near(late.Q1.slack, 0.1);
  near(late.Q3.holdSlack, -0.8);
  // 0.2 ns more, before the fork at R3 or after it.
  const with02 = (id: string) => analyze(NETLIST.map((n) => (n.id === id ? { ...n, dmax: n.dmax + 0.2, dmin: n.dmin + 0.2 } : n)), EXAMPLE);
  near(with02("b1").Q3.holdSlack, 0);
  near(with02("b1").Q1.slack, 1);
  near(with02("b1").Q3.slack, 6.4);
  near(with02("R3").R3.slack, 1); // a launch register's own delay is clock-to-Q
  const before = analyze(
    [...NETLIST.slice(0, 3), { id: "d", label: "d", kind: "gate", fanin: ["R3"], dmax: 0.2, dmin: 0.2 } as Node, ...NETLIST.slice(3).map((n) => ({ ...n, fanin: n.fanin.map((f) => (f === "R3" ? "d" : f)) }))],
    EXAMPLE,
  );
  near(before.Q3.holdSlack, 0);
  near(before.Q1.slack, 0.8);
});

test("both drawings hold every node", () => {
  const html = render();
  for (const n of NETLIST) assert.equal(html.split(`data-node="${n.id}"`).length, 3, n.id);
  assert.doesNotMatch(html, /NaN|Infinity|undefined/);
});
