// Checks the Gale-Shapley stepper against independent references: a brute
// force over all perfect matchings written here (not the model's), the
// exhaustive n = 3 census from the note's Python harness
// (content/algorithms/foundations/stable-matching-experiments/results_exhaustive.json),
// and the theorems the note proves, on random instances.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/gale-shapley-stepper/model.ts");
const r = await load("components/gale-shapley-stepper/render.ts");
const census = JSON.parse(readFileSync(new URL("../../../../content/algorithms/foundations/stable-matching-experiments/results_exhaustive.json", import.meta.url), "utf8"));

function perms(a) {
  if (a.length <= 1) return [a];
  return a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
}

// Independent stability check and brute force: match[c] is company c's student.
function stableRef(comp, stud, match) {
  const n = match.length;
  const who = [];
  match.forEach((s, c) => (who[s] = c));
  for (let c = 0; c < n; c++) {
    for (const s of comp[c].slice(0, comp[c].indexOf(match[c]))) {
      if (stud[s].indexOf(c) < stud[s].indexOf(who[s])) return false;
    }
  }
  return true;
}
const allStableRef = (comp, stud) => perms([...Array(comp.length).keys()]).filter((p) => stableRef(comp, stud, p));

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (n, rand) => {
  const a = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
};
function randomInstance(seed) {
  const rand = rng(seed);
  const n = 2 + Math.floor(rand() * 5);
  return { comp: Array.from({ length: n }, () => shuffle(n, rand)), stud: Array.from({ length: n }, () => shuffle(n, rand)) };
}

test("both runs are stable, optimal for the proposers and pessimal for the receivers", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const p = randomInstance(seed);
    const n = p.comp.length;
    const all = allStableRef(p.comp, p.stud);
    assert.deepEqual(m.allStable(p).map((x) => x.match.join()).sort(), all.map((x) => x.join()).sort(), `seed ${seed} stable set`);
    const c = m.companyPartners(m.run(p, "C"));
    const s = m.companyPartners(m.run(p, "S"));
    assert.ok(stableRef(p.comp, p.stud, c) && stableRef(p.comp, p.stud, s), `seed ${seed} stable`);
    for (const other of all) {
      for (let i = 0; i < n; i++) {
        // companies: GS(C) at least as good as any stable, GS(S) at least as bad
        assert.ok(p.comp[i].indexOf(c[i]) <= p.comp[i].indexOf(other[i]), `seed ${seed} company optimal`);
        assert.ok(p.comp[i].indexOf(s[i]) >= p.comp[i].indexOf(other[i]), `seed ${seed} company pessimal`);
      }
    }
    // the table's first row is the company-optimal matching, its last the student-optimal one
    const st = m.allStable(p);
    assert.equal(st[0].match.join(), c.join());
    assert.equal(st[st.length - 1].match.join(), s.join());
  }
});

test("proposals equal the proposers' rank sum and never exceed n² − n + 1", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const p = randomInstance(seed);
    const n = p.comp.length;
    for (const side of ["C", "S"]) {
      const run = m.run(p, side);
      const lists = side === "C" ? p.comp : p.stud;
      const rankSum = run.match.reduce((a, j, i) => a + lists[i].indexOf(j) + 1, 0);
      assert.equal(run.steps.length, rankSum);
      assert.ok(run.steps.length <= n * n - n + 1);
      // each receiver only ever trades up
      const recvLists = side === "C" ? p.stud : p.comp;
      let held = new Array(n).fill(-1);
      for (const st of run.steps) {
        st.holder.forEach((h, j) => {
          if (held[j] >= 0) assert.ok(h >= 0 && recvLists[j].indexOf(h) <= recvLists[j].indexOf(held[j]));
        });
        held = st.holder;
      }
    }
  }
});

test("the exhaustive n = 3 census matches the Python harness", () => {
  const ps = perms([0, 1, 2]);
  const hist = {};
  let maxProps = 0;
  let noTop = 0;
  for (const a of ps) for (const b of ps) for (const c of ps) {
    const comp = [a, b, c];
    for (const d of ps) for (const e of ps) for (const f of ps) {
      const p = { comp, stud: [d, e, f] };
      const st = m.allStable(p);
      hist[st.length] = (hist[st.length] ?? 0) + 1;
      maxProps = Math.max(maxProps, m.run(p, "C").steps.length);
      for (const x of st) {
        const who = m.invert(x.match);
        if (x.match.every((s, i) => comp[i][0] !== s) && who.every((ci, s) => p.stud[s][0] !== ci)) noTop++;
      }
    }
  }
  assert.deepEqual(Object.fromEntries(Object.entries(hist).map(([k, v]) => [k, v])), census.stable_count_histogram);
  assert.equal(maxProps, census.max_proposals);
  assert.equal(maxProps, 7);
  assert.equal(noTop, census.pairs_profile_stable_matching_with_no_top_choice);
});

test("presets tell the story the note uses them for", () => {
  const latin = m.preset("latin");
  assert.equal(m.allStable(latin.prefs).length, 4);
  const intro = m.preset("intro");
  const run = m.run(intro.prefs, "C");
  assert.deepEqual(new Set(run.steps.map((s) => s.outcome)), new Set(["free", "trade", "reject"]));
  assert.equal(m.allStable(intro.prefs).length, 3);
  // in "lie", student S1 truly ranks C3 > C1 > C2 and gets C1; listing C2 above C1 gets it C3
  const lie = m.preset("lie");
  const honest = m.invert(m.companyPartners(m.run(lie.prefs, "C")))[0];
  assert.equal(honest, 0);
  const lied = { comp: lie.prefs.comp, stud: [m.promote(lie.prefs.stud[0], 2), ...lie.prefs.stud.slice(1)] };
  assert.deepEqual(lied.stud[0], [2, 1, 0]);
  assert.equal(m.invert(m.companyPartners(m.run(lied, "C")))[0], 2);
  // no company gains by reordering its own list (Dubins-Freedman), on every n = 3 company deviation here
  for (let c = 0; c < 3; c++) {
    const truth = lie.prefs.comp[c];
    const got = m.run(lie.prefs, "C").match[c];
    for (const alt of perms([0, 1, 2])) {
      const comp = lie.prefs.comp.map((l, i) => (i === c ? alt : l));
      const g2 = m.run({ comp, stud: lie.prefs.stud }, "C").match[c];
      assert.ok(truth.indexOf(g2) >= truth.indexOf(got));
    }
  }
});

test("the build renders a finished, disabled figure; stepping back to 0 narrates the start", () => {
  for (const id of ["intro", "latin", "lie", "missing"]) {
    const html = r.render({ preset: id });
    assert.match(html, /<figure class="gs"/);
    assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), `${id}: every button disabled at build time`);
    assert.match(html, /stops after \d+ proposals/);
  }
  const st = r.initialState({ preset: "intro" });
  st.step = 0;
  assert.match(r.narration(st), /No proposals yet/);
  st.step = 3;
  assert.match(r.narration(st), /C3 proposes to S1/);
  assert.match(r.board(st), /gs-broken/);
  st.side = "S";
  r.recompute(st);
  assert.equal(st.step, st.run.steps.length);
  assert.match(r.stableTable(st), /class="gs-this"[^]*?<td class="gs-tag">students</);
});
