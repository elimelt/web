// Checks the LightGCN graph figure against a NumPy reference that averages
// the layers over the full normalized adjacency matrix (lightgcn-graph.gen.py),
// the note's two-item example, and properties of the propagation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/lightgcn-graph/model.ts");
const r = await load("components/lightgcn-graph/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./lightgcn-graph.fixture.json", import.meta.url)));

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

test("scores match the NumPy layer-average reference", () => {
  for (const c of fixture) {
    const g = m.fromEdges(c.users, c.items, c.edges);
    const s = m.scoreMatrix(g, c.K);
    for (let u = 0; u < c.users; u++) for (let i = 0; i < c.items; i++) close(s[u][i], c.scores[u][i], `case K=${c.K} u${u} i${i}`);
  }
});

test("the note's example: weights 0.5 and 0.1", () => {
  // User 0 has items 0 (2 users) and 1 (50 users).
  const edges = [[0, 0], [0, 1], [1, 0]];
  for (let u = 2; u <= 50; u++) edges.push([u, 1]);
  const g = m.fromEdges(51, 2, edges);
  close(m.weight(g, 0, 0), 0.5, "niche item");
  close(m.weight(g, 0, 1), 0.1, "popular item");
});

test("swapping users and items transposes the scores", () => {
  for (const c of fixture.slice(0, 60)) {
    const g = m.fromEdges(c.users, c.items, c.edges);
    const a = m.scoreMatrix(g, c.K);
    const b = m.scoreMatrix(m.swapRoles(g), c.K);
    for (let u = 0; u < c.users; u++) for (let i = 0; i < c.items; i++) close(a[u][i], b[i][u], "transpose");
  }
});

test("K = 0 and K = 1 give no score to an unseen item; K = 2 does when a 3-walk exists", () => {
  for (const c of fixture) {
    const g = m.fromEdges(c.users, c.items, c.edges);
    for (let u = 0; u < c.users; u++) {
      for (const s of m.scores(g, u, c.K)) {
        if (c.K <= 1 && !s.seen) assert.equal(s.total, 0);
        if (c.K === 0) assert.equal(s.total, 0);
        if (c.K === 2 && !s.seen) assert.equal(s.total > 0, m.threeWalks(g, u, s.item).length > 0);
      }
    }
  }
});

test("parts add up, and the 3-edge part is the coefficient times the summed walk weights", () => {
  const g = m.exampleGraph();
  for (const K of [2, 3]) {
    for (const s of m.scores(g, 0, K)) {
      close(s.parts.reduce((a, p) => a + p.value, 0), s.total, "sum");
      const w3 = m.threeWalks(g, 0, s.item).reduce((a, w) => a + w.weight, 0);
      close(s.parts.find((p) => p.m === 3).value, (m.coefficient(3, K) * w3) / (K + 1) ** 2, "3-walks");
    }
  }
});

test("adding an edge for another user changes u1's scores two hops away", () => {
  const g = m.exampleGraph();
  const before = m.scores(g, 0, 2).map((s) => s.total);
  const after = m.scores(m.toggle(g, 2, 9), 0, 2).map((s) => s.total); // u3 gains i10
  assert.ok(after[9] > before[9]);
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="lightgcn-graph">/);
  assert.equal((html.match(/data-user=/g) || []).length, 8);
  assert.equal((html.match(/data-item=/g) || []).length, 10);
  assert.equal((html.match(/<button[^>]*disabled/g) || []).length, 2);
  assert.match(html, /lightgcn-graph-bar/);
  assert.match(html, /walks? of three edges/);
});
