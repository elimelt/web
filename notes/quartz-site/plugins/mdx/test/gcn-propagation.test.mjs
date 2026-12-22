// Checks the in-browser GCN against the NumPy model that trained it: on the
// exported subgraphs the JavaScript forward pass must give the logits
// gcn_cora.py computed on the whole Cora graph, at every hop count. With
// nodes removed it is checked against a dense matrix form of the same
// network, Z = A' relu(A' P) W1 with A' renormalized after the removal, and
// against the closed form for a target whose neighbours are all removed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const model = await load("components/gcn-propagation/model.ts");

test("matches the logits NumPy computed on the full graph", () => {
  assert.equal(model.targets.length, 4);
  for (const t of model.targets) {
    for (const h of [0, 1, 2]) {
      const z = model.logits(t.node, h);
      const ref = t.logits[String(h)];
      for (let c = 0; c < model.CLASSES; c++) {
        assert.ok(Math.abs(z[c] - ref[c]) < 1e-4, `node ${model.nodes[t.node].id}, hops ${h}, class ${c}: ${z[c]} vs ${ref[c]}`);
      }
    }
  }
});

test("each target's two-hop neighbourhood is complete", () => {
  // Every node within one hop of a target must have all its Cora neighbours
  // exported, or its layer-1 sum would be missing terms: d~ = neighbours + 1.
  for (const t of model.targets) {
    for (const [u, d] of model.ego(t.node)) {
      if (d <= 1) assert.equal(model.neighbours[u].length + 1, model.nodes[u].deg, `node ${model.nodes[u].id}`);
    }
  }
});

test("A_hat is symmetric with 1/d~ on the diagonal", () => {
  for (const [a, b] of model.edges) assert.equal(model.weight(a, b), model.weight(b, a));
  for (let u = 0; u < model.nodes.length; u++) assert.ok(Math.abs(model.weight(u, u) - 1 / model.nodes[u].deg) < 1e-15);
});

const idx = new Map(model.nodes.map((n, i) => [n.id, i]));
const byId = (...ids) => new Set(ids.map((id) => idx.get(id)));

/** Dense reference: the network as matrix products over every exported node, with removed nodes deleted. */
function dense(v, hops, removed) {
  const keep = model.nodes.map((_, i) => i).filter((i) => !removed.has(i));
  const pos = new Map(keep.map((u, k) => [u, k]));
  const deg = keep.map((u) => model.nodes[u].deg - model.neighbours[u].filter((w) => removed.has(w)).length);
  const n = keep.length;
  const A = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let k = 0; k < n; k++) A[k][k] = 1 / deg[k];
  for (const [a, b] of model.edges) {
    if (!pos.has(a) || !pos.has(b)) continue;
    const [i, j] = [pos.get(a), pos.get(b)];
    A[i][j] = A[j][i] = 1 / Math.sqrt(deg[i] * deg[j]);
  }
  const I = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  const mm = (X, Y) => X.map((row) => Y[0].map((_, c) => row.reduce((s, x, k) => s + x * Y[k][c], 0)));
  const P = keep.map((u) => model.nodes[u].p);
  const L1 = hops >= 1 ? A : I;
  const L2 = hops >= 2 ? A : I;
  // Only row v is needed; restrict the left factor to it to keep this quick.
  const H = mm(L1, P).map((row) => row.map((x) => Math.max(0, x)));
  const Z = mm([L2[pos.get(v)]], mm(H, model.W1));
  return Z[0];
}

test("with nodes removed, the forward pass matches the dense matrix form", () => {
  let seed = 3;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const t of model.targets) {
    const others = [...model.ego(t.node).keys()].filter((u) => u !== t.node);
    for (let trial = 0; trial < 6; trial++) {
      const removed = new Set(others.filter(() => rand() < 0.35));
      for (const h of [0, 1, 2]) {
        const got = model.logits(t.node, h, removed);
        const want = dense(t.node, h, removed);
        for (let c = 0; c < model.CLASSES; c++) assert.ok(Math.abs(got[c] - want[c]) < 1e-9, `node ${model.nodes[t.node].id} hops ${h}`);
      }
    }
  }
});

test("removing every neighbour gives the no-graph prediction, and nothing removed gives NumPy's", () => {
  for (const t of model.targets) {
    const all = new Set(model.neighbours[t.node]);
    const z = model.logits(t.node, 2, all);
    const ref = t.logits["0"];
    for (let c = 0; c < model.CLASSES; c++) assert.ok(Math.abs(z[c] - ref[c]) < 1e-4);
    const v = model.view(model.targets.indexOf(t));
    for (const h of [0, 1, 2]) assert.equal(v.pred[h], model.argmax(t.logits[String(h)]));
  }
});

test("the targets show the behaviours the note describes", () => {
  const pred = (i, h, removed) => model.view(i, removed).pred[h];
  const truth = (i) => model.nodes[model.targets[i].node].label;
  const [fixed, late, misled, hub] = [0, 1, 2, 3];
  assert.ok(pred(fixed, 0) !== truth(fixed) && pred(fixed, 1) === truth(fixed) && pred(fixed, 2) === truth(fixed));
  assert.ok(pred(late, 1) !== truth(late) && pred(late, 2) === truth(late));
  assert.ok(pred(misled, 0) === truth(misled) && pred(misled, 2) !== truth(misled));
  const rows = model.view(hub).rows;
  assert.ok(Math.min(...rows.map((r) => r.weight)) < 0.15);
  // Node 2326: removing neighbour 878 (class 5) restores the correct class at 2 hops.
  assert.equal(pred(misled, 2, byId(878)), truth(misled));
  // Node 1837: removing its two same-class neighbours 183 and 997 leaves it misclassified.
  assert.notEqual(pred(fixed, 2, byId(183, 997)), truth(fixed));
});

test("softmax rows sum to one and the layout keeps nodes inside the view", () => {
  for (let i = 0; i < model.targets.length; i++) {
    for (const h of [0, 1, 2]) {
      const s = model.view(i).probs[h].reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(s - 1) < 1e-12);
    }
    const pos = model.layout(model.targets[i].node);
    assert.equal(pos.size, model.ego(model.targets[i].node).size);
    for (const [x, y] of pos.values()) assert.ok(x >= 14 && x <= model.VIEW - 14 && y >= 14 && y <= model.VIEW - 14);
  }
});

test("renders the figure with real numbers, twice on a page", async () => {
  const { render } = await load("components/gcn-propagation/component.ts");
  const r = await load("components/gcn-propagation/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="gp" data-target="0">/);
  // Three hop counts, each a stacked bar of seven classes.
  assert.equal((html.match(/class="gp-row/g) ?? []).length, 3);
  assert.equal((html.match(/class="gp-seg /g) ?? []).length, 21);
  assert.ok(html.includes("Node <strong>1837</strong>"));
  // Four target buttons and the restore button, all disabled; every node but the target is a toggle, not yet focusable.
  assert.equal((html.match(/ disabled>/g) ?? []).length, 5);
  const others = model.ego(model.targets[0].node).size - 1;
  assert.equal((html.match(/role="button" data-node=/g) ?? []).length, others);
  assert.equal((html.match(/aria-disabled="true"/g) ?? []).length, others);
  assert.ok(!/tabindex/.test(html));
  assert.ok(!/\bid="/.test(html), "no page-global ids");
  const other = render({ target: 2 });
  assert.match(other, /data-target="2"/);
  // With a node removed: its toggle is pressed, its edges are dashed, and the story names it.
  const vw = model.view(2, byId(878));
  const svg = r.graphSvg(vw, true);
  assert.equal((svg.match(/aria-pressed="true"/g) ?? []).length, 1);
  assert.equal((svg.match(/gp-edge gp-cut/g) ?? []).length, model.neighbours[idx.get(878)].length);
  assert.equal((svg.match(/tabindex="0"/g) ?? []).length, model.ego(model.targets[2].node).size - 1);
  assert.match(r.storyHtml(vw), /With node 878 removed, the trained weights predict/);
});
