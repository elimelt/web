import assert from "node:assert/strict";
import { test } from "node:test";
import { TOPICS, W1, alone, argmax, degree, indexOf, ledger, links, papers, recorded, weight } from "./model.ts";
import { REACH, body, layout, pair, render } from "./render.ts";

const close = (a: number[], b: number[], eps: number, what: string) => a.forEach((x, k) => assert.ok(Math.abs(x - b[k]) < eps, `${what}: ${a} ${b}`));
const cases = [1837, 1834].map(indexOf);
const out = (...ids: number[]) => new Set(ids.map(indexOf));
const subsets = (i: number) => Array.from({ length: 2 ** links[i].length }, (_, b) => new Set(links[i].filter((_, k) => (b >> k) & 1)));

test("the sums are the scores NumPy computed on all of Cora", () => {
  for (const { node, logits } of recorded) {
    close(ledger(node).sum, logits["2"], 1e-4, `paper ${papers[node].id}`);
    close(alone(node), logits["0"], 1e-4, `paper ${papers[node].id} alone`);
  }
});

test("every paper within two links is there", () => {
  for (const i of cases) for (const j of [i, ...links[i]]) assert.equal(links[j].length + 1, papers[j].deg);
});

/** The same network as two dense matrix products over every exported paper that is still in. */
function dense(i: number, gone: ReadonlySet<number>): number[] {
  const n = papers.length;
  const a: number[][] = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (!gone.has(r) && !gone.has(c) && (r === c || links[r].includes(c)) ? 1 : 0)));
  const outside = papers.map((p, r) => p.deg - 1 - links[r].length); // links to papers that aren't exported
  const d = a.map((row, r) => row.reduce((s, x) => s + x, 0) + outside[r]);
  const s = a.map((row, r) => row.map((x, c) => (x ? x * d[r] ** -0.5 * d[c] ** -0.5 : 0)));
  const mul = (x: number[][], y: number[][]) => x.map((row) => y[0].map((_, c) => row.reduce((t, v, k) => t + v * y[k][c], 0)));
  const h = mul(s, papers.map((p) => p.p)).map((row) => row.map((v) => Math.max(0, v)));
  return mul([s[i]], mul(h, W1))[0];
}

test("with any of the neighbours out, the sums match the matrix form", () => {
  for (const i of cases) for (const gone of subsets(i)) close(ledger(i, gone).sum, dense(i, gone), 1e-9, `paper ${papers[i].id}`);
});

test("with every neighbour out, only the paper's own words are left", () => {
  for (const i of cases) close(ledger(i, new Set(links[i])).sum, alone(i), 1e-12, "alone");
});

test("what the text says of paper 1837", () => {
  const i = indexOf(1837);
  const name = (ids: number[]) => TOPICS[ledger(i, out(...ids)).answer];
  assert.equal(TOPICS[papers[i].label], "Neural networks");
  assert.equal(TOPICS[argmax(alone(i))], "Theory");
  // Right as long as 183 or 997 is in, whoever else is out.
  for (const gone of subsets(i)) assert.equal(ledger(i, gone).answer === papers[i].label, !(gone.has(indexOf(183)) && gone.has(indexOf(997))));
  assert.equal(name([]), "Neural networks");
  // 183 and 997 have the same neighbours, themselves included, so they say the same.
  const around = (id: number) => [indexOf(id), ...links[indexOf(id)]].sort((a, b) => a - b);
  assert.deepEqual(around(183), around(997));
  const adds = (id: number) => ledger(i).rows.find((r) => r.paper === indexOf(id))!.adds;
  close(adds(183), adds(997), 1e-12, "same rows");
  assert.equal(adds(183)[3].toFixed(2), "0.96");
  assert.equal(weight(i, indexOf(183)).toFixed(3), "0.224");
  assert.equal((adds(183)[3] / weight(i, indexOf(183))).toFixed(2), "4.28");
  assert.deepEqual([degree(i), degree(indexOf(183))], [5, 4]);
  assert.ok([183, 997, 1330, 1768].every((id) => papers[indexOf(id)].split !== "train"));
});

test("what the text says of paper 1834", () => {
  const i = indexOf(1834);
  const right = papers[i].label;
  assert.equal(TOPICS[right], "Reinforcement learning");
  assert.equal(argmax(alone(i)), right);
  assert.equal(TOPICS[ledger(i).answer], "Genetic algorithms");
  assert.deepEqual(links[i].map((j) => [papers[j].id, TOPICS[papers[j].label]]).sort(), [
    [1833, "Genetic algorithms"], [2359, "Genetic algorithms"], [372, "Reinforcement learning"], [449, "Genetic algorithms"], [800, "Genetic algorithms"],
  ]);
  // No single paper is enough, and only one pair is.
  const saves = subsets(i).filter((gone) => ledger(i, gone).answer === right).map((gone) => [...gone].map((j) => papers[j].id).sort((a, b) => a - b));
  assert.equal(Math.min(...saves.map((s) => s.length)), 2);
  assert.deepEqual(saves.filter((s) => s.length === 2), [[800, 1833]]);
  // Its own row leans the wrong way, because the first step mixed the neighbours in.
  const own = ledger(i).rows[0].adds;
  assert.deepEqual([own[1], own[2]].map((x) => x.toFixed(2)), ["0.25", "0.29"]);
});

test("no link in the drawings runs behind a paper it doesn't join", () => {
  for (const i of cases) {
    const at = layout(i);
    const near = [i, ...links[i]];
    for (const a of near) for (const b of links[a]) for (const n of near) {
      if (n === a || n === b) continue;
      const [[x1, y1], [x2, y2], [x, y]] = [at.get(a)!, at.get(b)!, at.get(n)!];
      for (let u = 0; u <= 1; u += 0.01) assert.ok(Math.abs(x1 + u * (x2 - x1) - x) > 23 || Math.abs(y1 + u * (y2 - y1) - y) > 11, [a, b, n].map((j) => papers[j].id).join());
    }
  }
});

test("the key says why the second topic has a column", () => {
  assert.match(render(1837), /Neural networks: the correct topic<.*Theory: predicted without links</);
  assert.match(render(1834), /Reinforcement learning: the correct topic<.*Genetic algorithms: predicted with links</);
});

test("the markup", () => {
  for (const i of cases) {
    const html = render(papers[i].id);
    assert.equal(html.match(/<button/g)!.length, links[i].length);
    assert.equal(html.match(/ disabled>/g)!.length, links[i].length);
    assert.ok(!html.includes("NaN"));
    // The drawing has one line for each link that the two rounds use.
    const used = new Set([i, ...links[i]].flatMap((a) => links[a].map((b) => [a, b].sort((p, q) => p - q).join())));
    assert.equal(html.match(/<line/g)!.length, used.size);
    for (const gone of subsets(i)) {
      assert.equal(body(i, gone, true).match(/aria-pressed="true"/g)?.length ?? 0, gone.size);
      for (const t of pair(i)) assert.ok(Math.abs(ledger(i, gone).sum[t]) < REACH);
    }
    for (const [x, y] of layout(i).values()) assert.ok(x >= 7 && x <= 243 && y >= 7 && y <= 243);
  }
  assert.throws(() => render(1));
});
