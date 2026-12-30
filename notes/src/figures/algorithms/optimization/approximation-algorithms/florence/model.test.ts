import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FAMILIES, LARGEST, MARRIAGES, STATES, bothEnds, floor, groups, missed, sentence, toggleClaim } from "./model.ts";

const recorded = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/optimization/approximation-experiments/floors.json", import.meta.url), "utf8")).florence;

/** The smallest cover of some marriages, by trying every set of families. */
function fewest(edges: readonly number[]): { size: number; count: number } {
  const masks = edges.map((i) => MARRIAGES[i].reduce((m, f) => m | (1 << FAMILIES.indexOf(f)), 0));
  let size = 99;
  let count = 0;
  for (let s = 0; s < 1 << FAMILIES.length; s++) {
    if (!masks.every((m) => m & s)) continue;
    let n = 0;
    for (let x = s; x; x &= x - 1) n++;
    if (n < size) [size, count] = [n, 0];
    if (n === size) count++;
  }
  return { size, count };
}
const every = MARRIAGES.map((_, i) => i);

/** Every set of marriages "both ends" can act on. */
function runs(): number[][] {
  const seen = new Map<string, number[]>();
  const grow = (taken: number[], free: number[]) => {
    if (!free.length) return void seen.set([...taken].sort((a, b) => a - b).join(), taken);
    for (const e of free) if (MARRIAGES[e].some((f) => MARRIAGES[free[0]].includes(f))) grow([...taken, e], free.filter((x) => !MARRIAGES[x].some((f) => MARRIAGES[e].includes(f))));
  };
  grow([], every);
  return [...seen.values()];
}

test("the optimum is the recorded one", () => {
  const { size, count } = fewest(every);
  assert.deepEqual([size, count], [recorded.opt, recorded.optimal_covers]);
});

test("both ends: every run covers, picks twice what it proves, and the sizes are the recorded ones", () => {
  const sizes: Record<string, number> = {};
  for (const r of runs()) {
    const s = bothEnds([...r, ...every]);
    assert.equal(s.claims.length, r.length);
    assert.deepEqual(missed(s.picked), []);
    assert.equal(s.picked.length, 2 * floor(s.claims));
    assert.ok(floor(s.claims) <= recorded.opt);
    sizes[r.length] = (sizes[r.length] ?? 0) + 1;
  }
  assert.deepEqual(sizes, recorded.both_ends_runs);
});

test("a group needs what brute force says, and no floor is ever above the optimum", () => {
  // A small generator, so that a failure can be repeated.
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  let claims: number[] = [];
  let best = 0;
  for (let i = 0; i < 20000; i++) {
    claims = toggleClaim(claims, random(MARRIAGES.length));
    const gs = groups(claims);
    assert.equal(new Set(claims).size, claims.length);
    assert.equal(gs.flatMap((g) => g.families).length, new Set(gs.flatMap((g) => g.families)).size, "groups share no family");
    assert.ok(gs.every((g) => g.families.length <= LARGEST));
    best = Math.max(best, floor(claims));
    if (i % 100 === 0) for (const g of gs) assert.equal(g.needs, fewest(g.claims).size);
  }
  assert.ok(best <= recorded.opt);
});

test("the states the text names", () => {
  const read = (name: string) => [STATES[name].picked.length, floor(STATES[name].claims), missed(STATES[name].picked).length];
  assert.deepEqual(read("opening"), [12, 6, 0]);
  assert.deepEqual(read("four"), [8, 4, 0]);
  assert.deepEqual(read("seven"), [14, 7, 0]);
  assert.deepEqual(read("met"), [8, 8, 0]);
  assert.deepEqual(read("empty"), [0, 0, 20]);
  for (const name of ["opening", "four", "seven"]) assert.deepEqual(bothEnds([...STATES[name].claims, ...every]), STATES[name], `${name} is a finished run`);
});

test("from the opening, two changes to the proof and four to the cover make them meet", () => {
  const at = (a: string, b: string) => MARRIAGES.findIndex((m) => m.includes(a) && m.includes(b));
  let c = STATES.opening.claims;
  for (const [a, b] of [["Bischeri", "Peruzzi"], ["Bischeri", "Strozzi"]]) c = toggleClaim(c, at(a, b));
  assert.equal(floor(c), 7);
  c = toggleClaim(c, at("Barbadori", "Medici"));
  for (const [a, b] of [["Acciaiuoli", "Medici"], ["Barbadori", "Castellani"]]) c = toggleClaim(c, at(a, b));
  assert.equal(floor(c), 8);
  const picked = STATES.opening.picked.filter((f) => !["Ginori", "Lamberteschi", "Pazzi", "Ridolfi"].includes(f));
  assert.match(sentence({ picked, claims: c }), /^The bound equals the size of the cover, so these eight/);
});

test("busiest first finds eight however ties are broken", () => {
  const sizes = new Set<number>();
  const seen = new Set<string>();
  const go = (picked: string[]) => {
    const key = [...picked].sort().join();
    if (seen.has(key)) return;
    seen.add(key);
    const left = missed(picked);
    if (!left.length) return void sizes.add(picked.length);
    const ties = FAMILIES.map((f) => left.filter((i) => MARRIAGES[i].includes(f)).length);
    FAMILIES.forEach((f, i) => ties[i] === Math.max(...ties) && go([...picked, f]));
  };
  go([]);
  assert.deepEqual([...sizes], [8]);
});

test("the two hints towards a triangle", () => {
  const at = (a: string, b: string) => MARRIAGES.findIndex((m) => m.includes(a) && m.includes(b));
  const say = (claims: number[]) => sentence({ picked: STATES.opening.picked, claims }, claims.at(-1));
  assert.equal(say([at("Peruzzi", "Strozzi"), at("Bischeri", "Peruzzi")]), "Peruzzi is in both marriages, so one pick can cover both. With Bischeri–Strozzi as well, these three families need two.");
  assert.match(say([at("Albizzi", "Medici"), at("Medici", "Salviati")]), /^Medici is .* The second doesn’t raise the bound\.$/);
  assert.match(sentence(STATES.seven), /at most seven pairs\.$/);
  assert.doesNotMatch(sentence(STATES.four), /at most/);
});
