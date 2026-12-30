import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { KINDS, MOST, N, SIZES, UNSEEN, data, embed, likes, same, solve, svd } from "./model.ts";
import type { Cell } from "./model.ts";
import { about, render } from "./render.ts";

const near = (a: number, b: number, by: number, what = "") => assert.ok(Math.abs(a - b) <= by, `${what} ${a} and ${b}`);

test("the closed form agrees with alternating least squares in numpy", () => {
  const url = new URL("../../../../../../content/ml/recommender-systems/wide-and-deep-experiments/reference.json", import.meta.url);
  const cases = JSON.parse(readFileSync(url, "utf8")) as { exceptions: Cell[]; d: number; fit: number[][] }[];
  assert.ok(cases.length >= 8);
  for (const { exceptions, d, fit } of cases) {
    const mine = embed(data(exceptions), d);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) near(mine[r][c], fit[r][c], 0.002, `${JSON.stringify(exceptions)} ${d} at ${r},${c}:`);
  }
});

test("the singular value decomposition puts a table back together", () => {
  const table = likes.map((row, r) => row.map((x, c) => x + Math.sin(3 * r + 7 * c)));
  const { s, us, v } = svd(table);
  for (let i = 1; i < N; i++) assert.ok(s[i] <= s[i - 1]);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) near(us[r].reduce((sum, x, k) => sum + x * v[c][k], 0), table[r][c], 1e-9);
});

test("crosses beside two numbers leave every shown pair right", () => {
  const picks: Cell[][] = [[], [[6, 2]], [[0, 0], [1, 5], [2, 2], [7, 1]], [[3, 0], [3, 2], [3, 3], [3, 7]], [[0, 4], [1, 4], [5, 4], [6, 4]]];
  for (const e of picks) {
    const o = solve(e, 2);
    assert.equal(o.crosses.wrong, 0);
    near(o.crosses.scores[UNSEEN[0]][UNSEEN[1]], likes[UNSEEN[0]][UNSEEN[1]], 1e-9);
    // Two numbers do fit what is left: the pairs that are neither exceptions nor unseen pin them down.
    e.forEach(([r, c], k) => near(likes[r][c] + o.crosses.weights[k], o.data[r][c], 1e-9));
  }
});

test("the text's numbers", () => {
  const one = solve([[6, 2]], 2).embeddings;
  assert.equal(one.wrong, 12); // the exception and eleven others
  near(one.scores[6][2], -0.7, 0.05);
  const want = data([[6, 2]]);
  const turned = one.scores.flatMap((row, r) => row.map((x, c) => one.off[r][c] > 0.1 && x * want[r][c] < 0));
  assert.equal(turned.filter(Boolean).length, 1); // the other eleven keep their sign
  assert.equal(solve([[6, 2]], 3).embeddings.wrong, 0);
  assert.equal(solve([[6, 2], [1, 5]], 4).embeddings.wrong, 0);
  assert.ok(solve([[6, 2], [1, 5]], 3).embeddings.wrong > 12);
  // Exceptions in one row share one more number.
  assert.equal(solve([[6, 2], [6, 3], [6, 1], [6, 6]], 3).embeddings.wrong, 0);
});

test("scores stay on the drawing's scale in every state of up to two exceptions", () => {
  let most = 0;
  for (let a = 0; a < 64; a += 5) for (let b = 0; b < 64; b += 7) for (const d of SIZES) {
    const cells = [a, b].map((i): Cell => [Math.floor(i / 8), i % 8]).filter((c) => !same(c, UNSEEN));
    most = Math.max(most, ...solve(cells, d).embeddings.scores.flat().map(Math.abs));
  }
  assert.ok(most < 2.6, `${most}`);
});

test("the build draws both tables", () => {
  const html = render();
  assert.equal(html.match(/data-cell=/g)?.length, 2 * N * N);
  assert.equal(KINDS.length, 8);
  assert.equal(MOST, 4);
});

test("where the mistakes of the opening state are", () => {
  const { off } = solve([[6, 2]], 2).embeddings;
  let inLine = 0;
  off.forEach((row, r) => row.forEach((x, c) => (inLine += x > 0.1 && (r === 6 || c === 2) && !(r === 6 && c === 2) ? 1 : 0)));
  assert.equal(inLine, 10);
});

test("lists that remember four exceptions forget the pair nobody was shown", () => {
  const four: Cell[] = [[6, 2], [0, 0], [1, 5], [7, 4]];
  const o = solve(four, 6);
  assert.equal(o.embeddings.wrong, 0);
  near(solve([[6, 2]], 2).embeddings.scores[3][4], 1.1, 0.05);
  near(o.embeddings.scores[3][4], -0.1, 0.05);
  near(o.crosses.scores[3][4], 1.13, 0.01);
});

test("the line below the tables adds up", () => {
  const one: Cell[] = [[6, 2]];
  const line = about(solve(one, 2), one, [6, 2]).replace(/<[^>]*>/g, "");
  assert.equal(line, "Health × Music is 1.6 in the data. Embeddings alone give −0.7. With crosses they give −1.6, and the cross adds 3.2, for a total of 1.6.");
});

test("embeddings left as they were have one pair wrong, and more squared error than the fit", () => {
  const want = data([[6, 2]]);
  const misses = (t: number[][]) => t.flatMap((row, r) => row.map((x, c) => (same([r, c], UNSEEN) ? 0 : Math.abs(x - want[r][c]))));
  const squares = (t: number[][]) => misses(t).reduce((sum, x) => sum + x * x, 0);
  assert.equal(misses(likes).filter((x) => x > 0.1).length, 1);
  assert.ok(squares(likes) > 1.4 * squares(embed(want, 2)));
});
