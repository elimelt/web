import assert from "node:assert/strict";
import { test } from "node:test";
import { NAMES, above, breadthFirst, depthFirst, level, undirected } from "./model.ts";

const g = undirected();
const dfs = depthFirst(g);
const bfs = breadthFirst(g);

// The parents are what NetworkX gives for the same lists (check.py prints them).
test("both trees", () => {
  assert.deepEqual(dfs.parent, { app: null, db: "app", log: "db", config: "log", web: "log", auth: "web" });
  assert.deepEqual(bfs.parent, { app: null, db: "app", web: "app", log: "db", auth: "db", config: "log" });
});

test("edges outside the depth-first tree lead to an ancestor, those outside the other run across", () => {
  assert.deepEqual(dfs.rest, [["app", "web"], ["db", "auth"]]);
  assert.deepEqual(bfs.rest, [["log", "web"], ["web", "auth"]]);
  for (const [u, v] of dfs.rest) assert.ok(above(dfs, v).includes(u));
  for (const [u, v] of bfs.rest) assert.ok(!above(bfs, v).includes(u) && !above(bfs, u).includes(v));
});

test("web is next to app but three levels down, and log to config is the only bridge", () => {
  assert.equal(level(dfs, "web"), 3);
  assert.equal(level(bfs, "web"), 1);
  const bridges: string[] = [];
  for (const u of NAMES)
    for (const v of g[u]) {
      if (NAMES.indexOf(u) > NAMES.indexOf(v)) continue;
      const cut = { ...g, [u]: g[u].filter((w) => w !== v), [v]: g[v].filter((w) => w !== u) };
      if (Object.keys(breadthFirst(cut).parent).length < NAMES.length) bridges.push(`${u}-${v}`);
    }
  assert.deepEqual(bridges, ["log-config"]);
});
