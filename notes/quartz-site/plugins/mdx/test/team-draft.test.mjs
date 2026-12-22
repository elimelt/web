// Checks the team-draft model against an independent Python implementation
// written from Chapelle et al.'s pseudo-code (team-draft.gen.py writes the
// fixture: the same coin sequences give the same merged list and teams), and
// by Monte Carlo that clicks which ignore the rankers split the credit evenly.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/team-draft/model.ts");
const r = await load("components/team-draft/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "team-draft.fixture.json"), "utf8"));

test("merged lists match the Python reference for the same coins", () => {
  assert.ok(fixture.length >= 500);
  for (const c of fixture) {
    let i = 0;
    const d = m.teamDraft(c.A, c.B, () => c.bits[i++] === 1, 10);
    assert.deepEqual(d.list, c.list, JSON.stringify(c));
    assert.deepEqual(d.team, c.team);
    assert.equal(d.first.length, i, "one coin per level round");
  }
});

test("structural properties of every draft", () => {
  const rand = mulberry32(8);
  for (let t = 0; t < 2000; t++) {
    const pool = Array.from({ length: 20 }, (_, i) => i);
    const pick = () => pool.filter(() => rand() < 0.5).sort(() => rand() - 0.5);
    const A = pick();
    const B = pick();
    if (!A.length || !B.length) continue;
    const d = m.teamDraft(A, B, () => rand() < 0.5, 10);
    assert.equal(new Set(d.list).size, d.list.length, "no duplicates");
    let a = 0;
    let b = 0;
    d.team.forEach((tm, i) => {
      tm === "A" ? a++ : b++;
      assert.ok(Math.abs(a - b) <= 1, "teams stay level within one pick");
      const own = tm === "A" ? A : B;
      // Each pick is the drafting team's best result not yet in the list.
      assert.equal(d.list[i], own.find((x) => !d.list.slice(0, i).includes(x)));
    });
  }
});

test("a full page of ten always has five results from each team", () => {
  for (const u of r.USERS) {
    for (let seed = 0; seed < 200; seed++) {
      const d = m.teamDraft(u.pop, u.knn, m.coinFrom(seed), 10);
      assert.equal(d.list.length, 10);
      assert.equal(d.team.filter((t) => t === "A").length, 5);
    }
  }
});

test("random clicks split the credit evenly (Monte Carlo)", () => {
  for (const [i, u] of r.USERS.entries()) {
    const n = 20000;
    const t = m.randomTally(u.pop, u.knn, n, 0.3, 100 + i, 10);
    assert.equal(t.A + t.B + t.tie, n);
    const decided = t.A + t.B;
    // Under the null each decided impression is a fair coin: within 4 standard deviations.
    assert.ok(Math.abs(t.A - decided / 2) < 4 * Math.sqrt(decided / 4), `user ${u.user}: ${t.A} vs ${t.B}`);
    assert.ok(Math.abs(t.shareA - 0.5) < 0.02, `share ${t.shareA}`);
  }
});

test("clicks on the held-out likes favour the ranker that retrieved them", () => {
  for (const u of r.USERS) {
    const inA = u.held.filter((b) => u.pop.includes(b) && !u.knn.includes(b)).length;
    const inB = u.held.filter((b) => u.knn.includes(b) && !u.pop.includes(b)).length;
    const t = m.redrawTally(u.pop, u.knn, new Set(u.held), 500, 0, 10);
    if (inA === 0 && inB > 0) assert.equal(t.A, 0);
    if (inB === 0 && inA > 0) assert.equal(t.B, 0);
  }
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="team-draft">/);
  assert.equal((html.match(/class="team-draft-row /g) ?? []).length, 10);
  assert.ok(html.includes("is preferred for this impression"));
  const controls = html.match(/<(button|select)\b[^>]*>/g);
  assert.ok(controls.length >= 15);
  for (const c of controls) assert.match(c, /disabled/);
});
