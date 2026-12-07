// Checks the in-browser GCN against the NumPy model that trained it: on the
// exported subgraphs the JavaScript forward pass must give the logits
// gcn_cora.py computed on the whole Cora graph, at every hop count.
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

test("the targets show the behaviours the note describes", () => {
  const pred = (i, h) => model.view(i, h).pred;
  const truth = (i) => model.nodes[model.targets[i].node].label;
  const [fixed, late, misled, hub] = [0, 1, 2, 3];
  assert.ok(pred(fixed, 0) !== truth(fixed) && pred(fixed, 1) === truth(fixed) && pred(fixed, 2) === truth(fixed));
  assert.ok(pred(late, 1) !== truth(late) && pred(late, 2) === truth(late));
  assert.ok(pred(misled, 0) === truth(misled) && pred(misled, 2) !== truth(misled));
  const rows = model.view(hub, 2).rows;
  assert.ok(Math.min(...rows.map((r) => r.weight)) < 0.15);
});

test("softmax rows sum to one and the layout keeps nodes inside the view", () => {
  for (let i = 0; i < model.targets.length; i++) {
    for (const h of [0, 1, 2]) {
      const s = model.view(i, h).probs.reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(s - 1) < 1e-12);
    }
    const pos = model.layout(model.targets[i].node);
    assert.equal(pos.size, model.ego(model.targets[i].node).size);
    for (const [x, y] of pos.values()) assert.ok(x >= 14 && x <= model.VIEW - 14 && y >= 14 && y <= model.VIEW - 14);
  }
});

test("renders the figure with real numbers, twice on a page", async () => {
  const { render } = await load("components/gcn-propagation/component.ts");
  const html = render({});
  assert.match(html, /^<figure class="gp" data-target="0" data-hops="2">/);
  assert.equal((html.match(/class="gp-bar[" ]/g) ?? []).length, 7);
  assert.ok(html.includes("Node <strong>1837</strong>"));
  assert.equal((html.match(/ disabled>/g) ?? []).length, 7);
  assert.ok(!/\bid="/.test(html), "no page-global ids");
  const other = render({ target: 2, hops: 0 });
  assert.match(other, /data-target="2" data-hops="0"/);
});
