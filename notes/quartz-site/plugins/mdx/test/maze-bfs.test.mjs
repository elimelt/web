// Checks the maze BFS figure against Dijkstra's algorithm with unit weights,
// computed independently in Python (maze-bfs.gen.py), and checks the parent
// paths and the source partition by their defining properties.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/maze-bfs/model.ts");
const { render } = await load("components/maze-bfs/component.ts");
const cases = JSON.parse(readFileSync(new URL("./maze-bfs.fixture.json", import.meta.url), "utf8"));
const mazeOf = (c) => ({ w: c.w, h: c.h, wall: [...c.wall].map((ch) => ch === "#"), sources: c.sources });

test("distances equal the Python Dijkstra reference", () => {
  for (const c of cases) assert.deepEqual([...m.bfs(mazeOf(c)).dist], c.dist);
});

test("adjacent reached cells differ by at most one move, and by exactly one with a single source", () => {
  for (const c of cases) {
    const maze = mazeOf(c);
    const s = m.bfs(maze);
    for (let u = 0; u < c.w * c.h; u++) {
      if (s.dist[u] < 0) continue;
      for (const v of m.neighbors(maze, u)) {
        assert.ok(s.dist[v] >= 0, "a neighbor of a reached cell is reached");
        const gap = Math.abs(s.dist[v] - s.dist[u]);
        assert.ok(gap <= 1);
        // One source: the grid is bipartite, so neighbors have distances of opposite parity.
        if (maze.sources.length === 1) assert.equal(gap, 1);
      }
    }
  }
});

test("each parent path is a walk of dist[t] moves to the source that owns t", () => {
  for (const c of cases) {
    const maze = mazeOf(c);
    const s = m.bfs(maze);
    for (let t = 0; t < c.w * c.h; t++) {
      const p = m.path(s, t);
      if (s.dist[t] < 0) {
        assert.equal(p.length, 0);
        continue;
      }
      assert.equal(p.length, s.dist[t] + 1);
      for (let i = 0; i + 1 < p.length; i++) assert.ok(m.neighbors(maze, p[i]).includes(p[i + 1]));
      assert.equal(p.at(-1), maze.sources[s.root[t]]);
    }
  }
});

test("the owning source is a nearest one: a BFS from it alone gives the same distance", () => {
  for (const c of cases.slice(0, 25)) {
    const maze = mazeOf(c);
    const s = m.bfs(maze);
    const alone = maze.sources.map((src) => m.bfs({ ...maze, sources: [src] }).dist);
    for (let u = 0; u < c.w * c.h; u++) {
      if (s.dist[u] < 0) continue;
      assert.equal(alone[s.root[u]][u], s.dist[u]);
      for (const d of alone) if (d[u] >= 0) assert.ok(d[u] >= s.dist[u]);
    }
  }
});

test("edits: walls drop sources, sources clear walls, at most MAX_SOURCES", () => {
  let maze = m.parse(m.START);
  const s0 = maze.sources[0];
  assert.deepEqual(m.setWall(maze, s0, true).sources, []);
  const wallCell = maze.wall.indexOf(true);
  const t = m.toggleSource(maze, wallCell);
  assert.ok(t.ok && !t.maze.wall[wallCell]);
  for (let u = 1; u < 40 && maze.sources.length < m.MAX_SOURCES; u++) if (!maze.wall[u]) maze = m.toggleSource(maze, u).maze;
  assert.equal(maze.sources.length, m.MAX_SOURCES);
  assert.equal(m.toggleSource(maze, 60).ok, false);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render({});
  const start = m.parse(m.START);
  assert.match(html, /^<figure class="maze-bfs">/);
  assert.equal((html.match(/<rect class="maze-bfs-(wall|open|unreached)/g) ?? []).length, start.w * start.h);
  assert.match(html, /<polyline class="maze-bfs-path"/);
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 4);
  for (const b of buttons) assert.match(b, /disabled/);
  assert.match(html, /The search reaches \d+ of \d+ open cells/);
});
