// Checks the stable lattice model: its stable matchings against a brute-force
// enumeration written here on random 4 x 4 instances; Gale-Shapley's results
// against every enumerated matching (proposers' best, receivers' worst); the
// lattice's top, bottom and closure under the companywise better and worse
// combinations (Conway); and, over all 46,656 profiles with n = 3, the count
// histogram recorded by the note's own experiment script
// (stable-matching-experiments/results_exhaustive.json).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/stable-lattice/model.ts");
const r = await load("components/stable-lattice/render.ts");

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const shuffle = (rand, n) => {
  const a = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const randomPrefs = (rand, n) => ({
  comp: Array.from({ length: n }, () => shuffle(rand, n)),
  stud: Array.from({ length: n }, () => shuffle(rand, n)),
});

// Reference: all matchings by Heap's algorithm, stability by scanning every
// pair, with preferences compared through indexOf rather than rank tables.
function refStable(p) {
  const n = p.comp.length;
  const out = [];
  const a = [...Array(n).keys()];
  const blocked = (mt) => {
    for (let c = 0; c < n; c++) {
      for (const s of p.comp[c]) {
        if (s === mt[c]) break; // only students c prefers to its partner
        const holder = mt.indexOf(s);
        if (p.stud[s].indexOf(c) < p.stud[s].indexOf(holder)) return true;
      }
    }
    return false;
  };
  const visit = () => {
    if (!blocked(a)) out.push(a.join(""));
  };
  const c = new Array(n).fill(0);
  visit();
  let i = 0;
  while (i < n) {
    if (c[i] < i) {
      const j = i % 2 === 0 ? 0 : c[i];
      [a[j], a[i]] = [a[i], a[j]];
      visit();
      c[i]++;
      i = 0;
    } else {
      c[i] = 0;
      i++;
    }
  }
  return out.sort();
}

test("stable matchings match a brute-force enumeration on random instances", () => {
  const rand = rng(11);
  const seen = new Map();
  for (let t = 0; t < 2000; t++) {
    const p = randomPrefs(rand, 4);
    const got = m.stableMatchings(p).map((x) => x.join("")).sort();
    assert.deepEqual(got, refStable(p));
    seen.set(got.length, (seen.get(got.length) ?? 0) + 1);
  }
  assert.ok(seen.size >= 4, `counts seen: ${[...seen.keys()]}`);
});

test("Gale-Shapley ends at the top and bottom: best for proposers, worst for receivers", () => {
  const rand = rng(5);
  for (let t = 0; t < 1500; t++) {
    const p = randomPrefs(rand, 4);
    const lat = m.lattice(p);
    const all = lat.nodes.map((x) => x.m);
    const cg = m.galeShapley(p, "comp");
    const sg = m.galeShapley(p, "stud");
    for (const s of all) {
      for (let c = 0; c < 4; c++) {
        assert.ok(p.comp[c].indexOf(cg[c]) <= p.comp[c].indexOf(s[c]), "companies' best");
        assert.ok(p.comp[c].indexOf(sg[c]) >= p.comp[c].indexOf(s[c]), "companies' worst under student proposals");
      }
      for (let st = 0; st < 4; st++) {
        assert.ok(p.stud[st].indexOf(sg.indexOf(st)) <= p.stud[st].indexOf(s.indexOf(st)), "students' best");
        assert.ok(p.stud[st].indexOf(cg.indexOf(st)) >= p.stud[st].indexOf(s.indexOf(st)), "students' worst under company proposals");
      }
    }
    // Top and bottom of the drawing.
    assert.ok(lat.compTop >= 0 && lat.studBottom >= 0);
    const levels = lat.nodes.map((x) => x.level);
    assert.equal(levels[lat.compTop], 0);
    assert.equal(levels.filter((l) => l === 0).length, 1);
    const deepest = Math.max(...levels);
    assert.equal(levels[lat.studBottom], deepest);
    assert.equal(levels.filter((l) => l === deepest).length, 1);
    // Conway: the companywise better (and worse) of two stable matchings is stable.
    const keys = new Set(lat.nodes.map((x) => x.key));
    for (const a of all) {
      for (const b of all) {
        const up = a.map((s, c) => (p.comp[c].indexOf(s) <= p.comp[c].indexOf(b[c]) ? s : b[c]));
        const down = a.map((s, c) => (p.comp[c].indexOf(s) >= p.comp[c].indexOf(b[c]) ? s : b[c]));
        assert.ok(keys.has(up.join("")) && keys.has(down.join("")));
      }
    }
    // Covers go one level down or more, from a matching better for every company.
    for (const [u, v] of lat.covers) {
      assert.ok(lat.nodes[u].level < lat.nodes[v].level);
      assert.ok(m.compAtLeast(m.ranks(p.comp), lat.nodes[u].m, lat.nodes[v].m));
    }
  }
});

test("all 46,656 profiles with n = 3 reproduce the recorded count histogram", () => {
  const recorded = JSON.parse(
    readFileSync(new URL("../../../../content/algorithms/foundations/stable-matching-experiments/results_exhaustive.json", import.meta.url), "utf8"),
  );
  const perms = m.permutations(3);
  const hist = {};
  let profiles = 0;
  for (const a of perms) for (const b of perms) for (const c of perms) {
    for (const d of perms) for (const e of perms) for (const f of perms) {
      const k = m.stableMatchings({ comp: [a, b, c], stud: [d, e, f] }).length;
      hist[k] = (hist[k] ?? 0) + 1;
      profiles++;
    }
  }
  assert.equal(profiles, recorded.profiles);
  assert.deepEqual(hist, Object.fromEntries(Object.entries(recorded.stable_count_histogram).map(([k, v]) => [k, v])));
});

test("the presets: five stable matchings by default, ten for Knuth's instance", () => {
  assert.equal(m.lattice(m.DEFAULT).nodes.length, 5);
  const k = m.lattice(m.KNUTH);
  assert.equal(k.nodes.length, 10);
  assert.deepEqual(m.reorder([0, 1, 2, 3], 3, 0), [3, 0, 1, 2]);
  assert.deepEqual(m.reorder([0, 1, 2, 3], 0, 2), [1, 2, 0, 3]);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="stable-lattice"/);
  const buttons = html.match(/<button\b[^>]*>/g);
  assert.equal(buttons.length, 32);
  for (const b of buttons) assert.match(b, /\bdisabled\b/);
  assert.equal((html.match(/class="stable-lattice-node/g) || []).length, 5);
  assert.doesNotMatch(html, /tabindex/);
  assert.match(html, /5 of 24 matchings are stable/);
  assert.match(html, /companies propose/);
  assert.doesNotMatch(html, /undefined|NaN/);
  assert.equal((r.render({ preset: "knuth" }).match(/class="stable-lattice-node/g) || []).length, 10);
});
