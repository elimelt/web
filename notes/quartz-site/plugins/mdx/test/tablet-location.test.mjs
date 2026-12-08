// Checks the tablet-location simulation against the paper's two statements
// (an empty cache costs three round trips, one of them to Chubby; a stale
// cache costs up to six) and against a closed-form count written here
// independently of the model's step-by-step lookup.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/tablet-location/model.ts");
const r = await load("components/tablet-location/render.ts");

const all = [];
for (const cache of ["empty", "warm"])
  for (let row = 0; row < m.ROWS.length; row++)
    for (const user of [false, true])
      for (const meta of [false, true])
        for (const root of [false, true]) all.push({ cache, row, moved: { user, meta, root } });

// What a cold read of com.google.maps (in T2, indexed by M1) leaves in the
// cache when a read returns the requested entry and the next one.
const WARM = { root: true, meta: new Set(["M1", "M2"]), user: new Set(["T2", "T3"]) };
const TABLET_OF_ROW = ["T2", "T3", "T6"];
const META_OF = { T2: "M1", T3: "M1", T6: "M2" };

/** Round trips before the read, counted level by level. */
function reference(s) {
  const warm = s.cache === "warm";
  const t = TABLET_OF_ROW[s.row];
  const mt = META_OF[t];
  // Round trips until the root tablet has been read successfully.
  const rootRead = () => (warm && WARM.root ? (s.moved.root ? 1 + 1 + 1 : 1) : 1 + 1);
  // Round trips until the METADATA tablet has been read successfully.
  const metaRead = () => (warm && WARM.meta.has(mt) ? (s.moved.meta ? 1 + rootRead() + 1 : 1) : rootRead() + 1);
  if (warm && WARM.user.has(t)) return s.moved.user ? 1 + metaRead() : 0;
  return metaRead();
}

test("an empty cache costs three round trips, one of them to Chubby", () => {
  for (const s of all.filter((x) => x.cache === "empty")) {
    const o = m.simulate(s);
    assert.equal(o.locate, 3);
    assert.equal(o.steps.filter((x) => x.level === "chubby").length, 1);
    assert.equal(o.misses, 0);
  }
});

test("a stale cache costs at most six round trips, and six when every level moved", () => {
  const worst = Math.max(...all.map((s) => m.simulate(s).locate));
  assert.equal(worst, 6);
  const o = m.simulate(m.PRESETS.stale);
  assert.equal(o.locate, 6);
  assert.equal(o.misses, 3);
});

test("the step-by-step lookup matches the closed-form count in all 48 settings", () => {
  for (const s of all) assert.equal(m.simulate(s).locate, reference(s), JSON.stringify(s));
});

test("the warm cache is what the reference assumes", () => {
  const o = m.simulate({ cache: "warm", row: 0, moved: { user: false, meta: false, root: false } });
  assert.equal(o.before.root, "ts1");
  assert.deepEqual(Object.keys(o.before.meta).sort(), [...WARM.meta].sort());
  assert.deepEqual(Object.keys(o.before.user).sort(), [...WARM.user].sort());
});

test("requests that succeed reach the tablet's current server, and failures reach an old one", () => {
  for (const s of all) {
    const o = m.simulate(s);
    const last = o.steps.at(-1);
    assert.equal(last.level, "user");
    assert.ok(last.ok);
    for (const step of o.steps) {
      if (step.level === "chubby") continue;
      const now = o.world[step.tablet];
      assert.equal(step.ok, step.server === now, JSON.stringify(step));
      if (!step.ok) assert.ok(o.movedIds.has(step.tablet));
    }
    // A miss is only possible on an entry that was cached before the read.
    for (const step of o.steps.filter((x) => !x.ok)) {
      const cached = step.level === "root" ? o.before.root : step.level === "meta" ? o.before.meta[step.tablet] : o.before.user[step.tablet];
      assert.equal(cached, step.server);
    }
    // Afterwards every entry the lookup consulted is current; entries it did
    // not need may still be stale, since misses are found only on use.
    const t = m.tabletOf(m.ROWS[s.row].key);
    assert.equal(o.after.user[t.id], o.world[t.id]);
    const used = new Set(o.steps.map((x) => x.level));
    if (used.has("meta")) assert.equal(o.after.meta[t.meta], o.world[t.meta]);
    if (used.has("root")) assert.equal(o.after.root, o.world.root);
  }
});

test("moving more tablets never makes a lookup cheaper", () => {
  for (const s of all)
    for (const k of ["user", "meta", "root"]) {
      if (s.moved[k]) continue;
      const more = { ...s, moved: { ...s.moved, [k]: true } };
      assert.ok(m.simulate(more).locate >= m.simulate(s).locate);
    }
});

test("rows fall in the tablet whose range holds them", () => {
  assert.equal(m.tabletOf("com.google.maps/index.html").id, "T2");
  assert.equal(m.tabletOf("com.nytimes/index.html").id, "T3");
  assert.equal(m.tabletOf("org.wikipedia/wiki").id, "T6");
  assert.equal(m.tabletOf("a").id, "T1");
  assert.equal(m.tabletOf("com.ibm").id, "T2"); // end rows are inclusive
});

test("the figure renders every setting, numbering each round trip once, with labels that fit", () => {
  for (const s of all) {
    const o = m.simulate(s);
    for (const width of [r.W, r.W_NARROW]) {
      const svg = r.chart(o, width);
      assert.ok(!svg.includes("NaN") && !svg.includes("undefined"));
      const chips = [...svg.matchAll(/<g class="tl-chip[^"]*">.*?<text[^>]*>(\d+)<\/text>/g)].map((x) => Number(x[1]));
      assert.deepEqual(chips.sort((a, b) => a - b), o.steps.map((_, i) => i + 1));
      // Rough width check: 0.62 em per character at the text's font size.
      for (const g of svg.matchAll(/<rect x="[^"]*" y="[^"]*" width="([^"]*)"[^>]*\/><text class="tl-title"[^>]*>([^<]*)<\/text><text class="tl-sub"[^>]*>([^<]*)<\/text>/g)) {
        const w = Number(g[1]);
        assert.ok(g[2].length * 12 * 0.62 <= w - 4, `title "${g[2]}" in ${w}`);
        assert.ok(g[3].length * 11 * 0.62 <= w - 4, `sub "${g[3]}" in ${w}`);
      }
    }
    assert.equal((r.trace(o).match(/<li/g) ?? []).length, o.steps.length);
  }
  for (const key of Object.keys(m.PRESETS)) {
    const html = r.render({ preset: key });
    assert.ok(html.includes(`data-preset="${key}"`));
    assert.ok(html.includes("disabled"));
  }
});

test("the readout counts round trips with correct plurals", () => {
  assert.match(r.summary(m.simulate(m.PRESETS.cold)), /^3 round trips to locate T2, then the read: 4 in all\.$/);
  assert.match(r.summary(m.simulate(m.PRESETS.stale)), /^6 round trips to locate T2, 3 of them to servers/);
  assert.match(r.summary(m.simulate(m.PRESETS.warm)), /only round trip/);
  const one = m.simulate({ cache: "warm", row: 2, moved: { user: false, meta: false, root: false } });
  assert.equal(one.locate, 1);
  assert.match(r.summary(one), /^1 round trip to locate T6, then the read: 2 in all\.$/);
});

test("with an empty cache nothing counts as moved, and the moved buttons are switched off", () => {
  for (const s of all.filter((x) => x.cache === "empty")) {
    const o = m.simulate(s);
    assert.equal(o.movedIds.size, 0);
    assert.deepEqual(o.world, m.INITIAL);
    assert.ok(!r.chart(o, r.W).includes("tl-moved"));
  }
  assert.match(r.render({ preset: "cold" }), /class="tl-row tl-inactive" data-part="moved"/);
  assert.match(r.render({ preset: "stale" }), /class="tl-row" data-part="moved"/);
});

test("the height reserves hold the tallest state of each part", () => {
  const g = r.ghosts();
  const text = (h) => h.replace(/<[^>]*>/g, "").length;
  const outcomes = all.map((s) => m.simulate(s));
  const most = Math.max(...outcomes.map((o) => o.steps.length));
  assert.equal(most, 7);
  assert.equal(Math.max(...g.trace.map((t) => (t.match(/<li/g) ?? []).length)), most);
  for (const o of outcomes) {
    const mine = g.trace[o.setting.row];
    assert.ok((mine.match(/<li/g) ?? []).length >= o.steps.length);
    assert.ok(text(g.cache) >= text(r.cache(o)));
    assert.ok(g.readout.length >= r.summary(o).length);
  }
  const html = r.render({ preset: "cold" });
  assert.equal((html.match(/class="tl-trace tl-ghost" aria-hidden="true"/g) ?? []).length, m.ROWS.length);
  assert.equal((html.match(/data-part="trace"/g) ?? []).length, 1);
});
