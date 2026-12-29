import assert from "node:assert/strict";
import { test } from "node:test";
import { OPENING, ROWS, solve, type Growth } from "./model.ts";
import { growthText, resultHtml, whyHtml, messageFor } from "./render.ts";
import { read } from "./parse.ts";

// The reference: unroll the recurrence at n = 2^L with real-valued pieces, in
// units of 2^(L·unit) so that nothing overflows, and compare how it grows.
function unroll(terms: { a: number; c: number }[], k: number, j: number, L: number, work = 1): number {
  const memo = new Map<string, number>();
  const T = (used: number[]): number => {
    const l = L + used.reduce((s, times, i) => s + times * Math.log2(terms[i].c), 0);
    if (l < 1.5) return 1;
    const id = used.join();
    let v = memo.get(id);
    if (v === undefined) {
      v = work * 2 ** (k * l) * l ** j;
      terms.forEach((t, i) => (v! += t.a * T(used.map((u, x) => u + Number(x === i)))));
      memo.set(id, v);
    }
    return v;
  };
  return Math.log2(T(terms.map(() => 0)));
}
const log2 = (g: Growth, L: number): number => g.k * L + g.j * Math.log2(L) + g.l * Math.log2(Math.log2(L));

/** log2 of T(n) over the answer, at the larger n less at the smaller: near 0 when the answer is right. */
const drift = (terms: { a: number; c: number }[], k: number, j: number, g: Growth, from: number, to: number) =>
  unroll(terms, k, j, to) - log2(g, to) - (unroll(terms, k, j, from) - log2(g, from));

test("300 random recurrences grow as the answer says", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const pieces: [string, number][] = [["n/5", 1 / 5], ["n/4", 1 / 4], ["n/3", 1 / 3], ["n/2", 1 / 2], ["2n/3", 2 / 3], ["0.7n", 0.7], ["3n/4", 3 / 4]];
  const seen = { top: 0, equal: 0, leaves: 0 } as Record<string, number>;
  for (let done = 0; done < 300; ) {
    const terms = Array.from({ length: 1 + random(2) }, () => ({ a: 1 + random(4), piece: pieces[random(pieces.length)] }));
    const k = random(3);
    const j = random(3);
    const text = `${terms.map((t) => `${t.a}T(${t.piece[1] === 0.5 ? "⌈n/2⌉" : t.piece[0]})`).join(" + ")} + n^${k} log^${j} n`;
    const model = terms.map((t) => ({ a: t.a, c: t.piece[1] }));
    const s = solve(text);
    if (s.verdict !== "equal" && Math.abs(s.share! - 1) < 0.2) continue; // settles too slowly to judge
    done++;
    seen[s.verdict]++;
    const d = drift(model, k, j, s.growth, 50, 130);
    // Between the two sizes a wrong power of log n shows as 1.38, and a wrong power of n as 80
    // times the error. A sum ruled by its leaves also wobbles, by a factor of the share at most.
    const wobble = s.verdict === "leaves" ? Math.log2(s.share!) : 0;
    assert.ok(Math.abs(d) < 0.5 + wobble, `${text}: ${growthText(s.growth)} drifts by ${d}`);
  }
  assert.ok(seen.top > 20 && seen.equal > 20 && seen.leaves > 20, JSON.stringify(seen));
});

test("every row that divides n grows as the page says", () => {
  for (const [text] of [...ROWS.top, ...ROWS.equal, ...ROWS.leaves]) {
    const r = read(text);
    const terms = r.calls.map(({ a, call }) => ({ a, c: call.kind === "share" ? call.c : NaN }));
    const d = drift(terms, r.k, r.j, solve(text).growth, 80, 240);
    assert.ok(Math.abs(d) < 0.3, `${text} drifts by ${d}`);
  }
  // n / log n, not on the page: the harmonic sum.
  assert.equal(growthText(solve("2T(n/2) + n / log n").growth), "n log log n");
  // log log n against a constant: 0.3 would not tell them apart, the sums do
  const half = [{ a: 2, c: 0.5 }];
  const at = (L: number) => 2 ** (unroll(half, 1, -1, L) - L);
  assert.ok(Math.abs((at(800) - at(200)) / (Math.log(800) - Math.log(200)) - 1) < 0.02);
});

test("work in an O gives an O, unless the leaves alone cost as much", () => {
  // The least such work is none: Θ holds only if T still grows as the answer says.
  let seed = 11;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const pieces: [string, number][] = [["n/4", 1 / 4], ["n/3", 1 / 3], ["n/2", 1 / 2], ["2n/3", 2 / 3]];
  const seen = { O: 0, Θ: 0 };
  while (seen.O + seen.Θ < 200) {
    const terms = Array.from({ length: 1 + random(2) }, () => ({ a: 1 + random(4), piece: pieces[random(pieces.length)] }));
    const [k, j] = [random(3), random(3)];
    const s = solve(`${terms.map((t) => `${t.a}T(${t.piece[0]})`).join(" + ")} + O(n^${k} log^${j} n)`);
    if (s.verdict !== "equal" && Math.abs(s.share! - 1) < 0.2) continue;
    const model = terms.map((t) => ({ a: t.a, c: t.piece[1] }));
    const none = unroll(model, k, j, 160, 0) - log2(s.growth, 160) - (unroll(model, k, j, 10, 0) - log2(s.growth, 10));
    // One log n too many shows as -4 here. Rounding at the leaves stays under the log of a, at most 2.
    assert.equal(s.upper, none < -2.2, `${terms.map((t) => t.a + t.piece[0])} ${k} ${j}: ${none}`);
    seen[s.upper ? "O" : "Θ"]++;
  }
  assert.ok(seen.O > 30 && seen.Θ > 30, JSON.stringify(seen));
  const cases: [string, string][] = [
    ["2T(n/2) + O(n)", "O(n log n)"], ["3T(n/2) + O(n)", "Θ(n"], ["2T(n/2) + O(n / log^2 n)", "Θ(n)"], ["T(n/2) + O(1)", "O(log n)"],
    ["T(n-1) + O(n)", "O(n"], ["2T(n-1) + O(1)", "Θ(2"], ["T(√n) + O(1)", "O(log log n)"], ["4T(√n) + O(log n)", "Θ(log"],
    ["2T(n/2) + O(n) + n", "Θ(n log n)"], ["2T(n/2) + n + O(1)", "Θ(n log n)"], ["2T(n/2) + n O(log n)", "O(n log"], ["2T(n/2) + O(√n)^2", "O(n log n)"],
    ["T(n) = 2T(n/2) + O(n)", "O(n log n)"], ["T(n) ≤ 3T(n/2) + n", "O(n"], ["T(n) <= T(n/2) + 1", "O(log n)"], ["2T(n/2) + Θ(n)", "Θ(n log n)"],
  ];
  for (const [text, want] of cases) assert.ok(resultHtml(solve(text)).startsWith(`T(n) = ${want}`), `${text}: ${resultHtml(solve(text))}`);
  for (const text of ["2T(n/2) + n / O(log n)", "2T(n/2) + n - O(n)", "O(1)T(n/2) + n", "T(O(n)) + 1", "2T(n/2) + n O(log n)^(-1)"]) assert.throws(() => solve(text), text);
});

test("the rows stand under the verdict that they get", () => {
  for (const [verdict, rows] of Object.entries(ROWS)) for (const [text] of rows) assert.ok([verdict, "root"].includes(solve(text).verdict), text);
});

test("calls on n less a constant, against the numbers themselves", () => {
  const run = (calls: [number, number][], f: (n: number) => number, n: number) => {
    const T = [1, 1, 1, 1];
    for (let i = 4; i <= n; i++) T.push(calls.reduce((s, [a, d]) => s + a * T[i - d], 0) + f(i));
    return T[n];
  };
  const base = (text: string) => solve(text).growth.base;
  assert.equal(growthText(solve("T(n-1) + n").growth), "n²");
  assert.ok(Math.abs(run([[1, 1]], (n) => n, 4000) / run([[1, 1]], (n) => n, 2000) - 4) < 0.01);
  assert.equal(growthText(solve("T(n-3) + log n").growth), "n log n");
  for (const [text, calls] of [["2T(n-1) + 1", [[2, 1]]], ["T(n-1) + T(n-2) + 1", [[1, 1], [1, 2]]], ["3T(n-2) + n", [[3, 2]]]] as [string, [number, number][]][]) {
    const step = Math.sqrt(run(calls, (n) => n, 202) / run(calls, (n) => n, 200));
    assert.ok(Math.abs(base(text) - step) < 1e-9, `${text}: ${base(text)} and ${step}`);
  }
});

test("calls on √n, against the numbers themselves", () => {
  // T at n = 2^L is a T at 2^(L/2) plus the work
  const T = (a: number, f: (L: number) => number, L: number): number => (L <= 1 ? 1 : a * T(a, f, L / 2) + f(L));
  const cases: [string, number, (L: number) => number, (L: number) => number, string][] = [
    ["T(√n) + 1", 1, () => 1, (L) => Math.log2(L), "log log n"],
    ["2T(sqrt(n)) + log n", 2, (L) => L, (L) => L * Math.log2(L), "log n log log n"],
    ["4T(sqrt n) + log n", 4, (L) => L, (L) => L * L, "log² n"],
    ["T(n^(1/2)) + log^2 n", 1, (L) => L * L, (L) => L * L, "log² n"],
  ];
  for (const [text, a, f, g, want] of cases) {
    assert.equal(growthText(solve(text).growth), want);
    const [x, y] = [2 ** 60, 2 ** 120].map((L) => T(a, f, L) / g(L));
    assert.ok(Math.abs(y / x - 1) < 0.05, text);
  }
  assert.equal(growthText(solve("5T(√n) + n").growth), "n");
});

test("answers read as people write them", () => {
  const cases: [string, string][] = [
    ["T(n/2) + 1", "log n"], ["T(n/2) + n", "n"], ["2T(n/2) + 1", "n"], ["2T(n/2) + n", "n log n"],
    ["2T(n/2) + n log n", "n log² n"], ["2T(n/2) + n / log n", "n log log n"], ["3T(n/2) + n", "n^1.585"],
    ["4T(n/2) + n", "n²"], ["7T(n/2) + n²", "n^2.807"], ["T(n/5) + T(7n/10) + n", "n"],
    ["T(n/3) + T(2n/3) + n", "n log n"], ["T(n-1) + n", "n²"], ["2T(n-1) + 1", "2ⁿ"],
    ["T(n-1) + T(n-2) + 1", "1.618ⁿ"], ["T(√n) + 1", "log log n"],
    ["T(n) = 2T(n/2) + Θ(n)", "n log n"], ["2t(n/2)+O(n lg n)", "n log² n"], ["8T(n/4) + n^1.5", "n^1.5 log n"],
    ["8T(n/4) + n sqrt(n)", "n^1.5 log n"], ["T(⌈n/5⌉) + T(7n/10 + 6) + 10n", "n"], ["2T(n/2) + n^2 + 100n", "n²"],
    ["2T(n/2) + (log n)^2", "n"], ["T(n/2) + T(n/2) + n", "n log n"], ["2*T(0.5n) + n*log(n)", "n log² n"],
    ["2T(n/2) + n/log² n", "n"], ["9T(n/3) + n^2 log(n^2)", "n² log² n"], ["2T(n/4) + √n", "√n log n"], ["0.5T(n/2) + 1", "1"],
  ];
  for (const [text, want] of cases) assert.equal(growthText(solve(text).growth), want, text);
});

test("anything else gets a reason, never a wrong answer or a crash", () => {
  const bad = ["", "   ", "n", "2T(n/2)", "T(2n) + 1", "T(n) + 1", "nT(n/2) + n", "T(n/2) + T(n-1) + 1", "2T(n/2) + 1/n", "2T(n/2) - n",
    "T(log n) + 1", "2T(n/2", "2T() + n", "2T(n/2) + )", "2T(n/2) + 2^n", "2T(n/2) + n!", "T(T(n/2)) + 1", "T(n/2)^2 + 1", "T(n/2)T(n/3) + n",
    "alert(1)", "-T(n/2) + 1", "T(n/0) + 1", "T(0) + n", "2T(n/2) + n log log n", "<b>", "T(".repeat(3000), "(".repeat(3000) + "n"];
  for (const text of bad) {
    assert.throws(() => solve(text), text);
    const said = messageFor(text);
    assert.ok(said.length > 10 && said.length < 160 && !said.includes("<b>"), `${text.slice(0, 30)}: ${said}`);
  }
});

test("the opening state and every row can be shown", () => {
  for (const text of [OPENING, ...Object.values(ROWS).flat().map(([t]) => t)]) {
    const a = solve(text);
    assert.ok(resultHtml(a).includes("Θ("));
    assert.ok(!/NaN|undefined|Infinity/.test(whyHtml(a) + resultHtml(a)), text);
  }
});
