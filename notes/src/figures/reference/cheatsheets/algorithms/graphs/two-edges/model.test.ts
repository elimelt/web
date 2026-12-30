import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EDGES, SPOTS, cheaperPath, side, tree, type Edge } from './model.ts';

const names = Object.keys(SPOTS);

function spans(edges: readonly Edge[]): boolean {
  const label = Object.fromEntries(names.map((n) => [n, n]));
  for (const [, u, v] of edges) {
    const [from, to] = [label[u], label[v]];
    for (const n of names) if (label[n] === from) label[n] = to;
  }
  return new Set(Object.values(label)).size === 1;
}

test('the tree is the cheapest of all spanning trees, and the only one that cheap', () => {
  const found: { cost: number; edges: Edge[] }[] = [];
  for (let mask = 0; mask < 1 << EDGES.length; mask++) {
    const edges = EDGES.filter((_, i) => mask >> i & 1);
    if (edges.length === names.length - 1 && spans(edges)) found.push({ cost: edges.reduce((s, e) => s + e[0], 0), edges });
  }
  found.sort((a, b) => a.cost - b.cost);
  assert.ok(found.length > 50);
  assert.ok(found[0].cost < found[1].cost);
  assert.deepEqual(tree(), found[0].edges);
});

test('what the text says about the edges 7 and 6', () => {
  const at = (cost: number) => EDGES.find((e) => e[0] === cost)!;
  assert.deepEqual(cheaperPath(at(7))!.map((e) => e[0]).sort(), [2, 3, 4]);
  assert.equal(cheaperPath(at(6)), null);
  assert.deepEqual([...side(at(6))].sort(), ['a', 'b', 'c', 'd']);
  const leaving = EDGES.filter(([, u, v]) => side(at(6)).has(u) !== side(at(6)).has(v));
  assert.deepEqual(leaving.map((e) => e[0]), [6, 8, 9, 10]);
});
