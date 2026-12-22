// Checks the nested page-walk figure (static) and its model against the
// closed form for a two-dimensional walk, g + (g + 1)h (Bhargava et al., ASPLOS 2008), and
// against a second walker written in this file from the description of the
// hardware's order: for each guest level, translate that guest table's gPA
// through the host table, then read the guest entry; finally translate the
// data page's gPA.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/nested-walk/model.ts");
const r = await load("components/nested-walk/render.ts");

const SKIP = { "4k": 0, "2m": 1, "1g": 2 };
const all = [];
for (const guestLevels of [4, 5])
  for (const hostLevels of [4, 5])
    for (const guestPage of ["4k", "2m", "1g"])
      for (const hostPage of ["4k", "2m", "1g"]) all.push({ guestLevels, hostLevels, guestPage, hostPage, mode: "nested", cached: false });

const gOf = (s) => s.guestLevels - SKIP[s.guestPage];
const hOf = (s) => s.hostLevels - SKIP[s.hostPage];

/** The reference order, built independently: [kind, column, level read]. */
function reference(s) {
  const out = [];
  const hostWalk = (col) => {
    for (let l = s.hostLevels; l > s.hostLevels - hOf(s); l--) out.push(["host", col, l]);
  };
  let col = 0;
  for (let l = s.guestLevels; l > s.guestLevels - gOf(s); l--) {
    hostWalk(col);
    out.push(["guest", col, l]);
    col++;
  }
  hostWalk(col);
  return out;
}

const shape = (refs) => refs.map((x) => [x.kind, x.col, x.kind === "host" ? x.hostLevel : x.guestLevel]);

test("nested counts match g + (g + 1)h for all 36 combinations", () => {
  assert.equal(all.length, 36);
  for (const s of all) {
    const g = gOf(s);
    const h = hOf(s);
    const w = m.walk(s);
    assert.equal(w.g, g);
    assert.equal(w.h, h);
    assert.equal(w.refs.length, g + (g + 1) * h, JSON.stringify(s));
    assert.equal(w.refs.length, (g + 1) * (h + 1) - 1);
    assert.equal(w.refs.filter((x) => x.kind === "guest").length, g);
    assert.equal(w.refs.filter((x) => x.kind === "host").length, (g + 1) * h);
    assert.equal(w.saved.length, 0);
  }
});

test("the walk follows the hardware order, reference for reference", () => {
  for (const s of all) assert.deepEqual(shape(m.walk(s).refs), reference(s), JSON.stringify(s));
});

test("each guest read is preceded by exactly h host reads of its own column, and the walk ends with h host reads for the data page", () => {
  for (const s of all) {
    const w = m.walk(s);
    const h = hOf(s);
    w.refs.forEach((x, i) => {
      if (x.kind !== "guest") return;
      const before = w.refs.slice(i - h, i);
      assert.equal(before.length, h);
      assert.ok(before.every((b) => b.kind === "host" && b.col === x.col));
      assert.deepEqual(
        before.map((b) => b.hostLevel),
        Array.from({ length: h }, (_, k) => s.hostLevels - k),
      );
      if (i - h - 1 >= 0) assert.equal(w.refs[i - h - 1].kind, "guest");
    });
    const tail = w.refs.slice(-h);
    assert.ok(tail.every((b) => b.kind === "host" && b.col === gOf(s) && b.guestLevel === 0));
    assert.ok(w.refs.every((x) => x.label.length > 10));
  }
});

test("the paper's numbers: 24 for 4 over 4, 35 for 5 over 5, 15 with 2 MiB pages on both sides", () => {
  assert.equal(m.walk(m.PRESETS.full).refs.length, 24);
  assert.equal(m.walk(m.PRESETS.five).refs.length, 35);
  assert.equal(m.walk(m.PRESETS.huge).refs.length, 15);
  assert.equal(m.walk(m.PRESETS.cached).refs.length, 8);
  assert.equal(m.walk(m.PRESETS.shadow).refs.length, 4);
});

test("shadow paging reads one entry per level, down to the smaller of the two page sizes", () => {
  for (const s0 of all) {
    const s = { ...s0, mode: "shadow" };
    const w = m.walk(s);
    const expect = s.guestLevels - Math.min(SKIP[s.guestPage], SKIP[s.hostPage]);
    assert.equal(w.refs.length, expect, JSON.stringify(s));
    assert.ok(w.refs.every((x) => x.kind === "shadow"));
    assert.deepEqual(
      w.refs.map((x) => x.guestLevel),
      Array.from({ length: expect }, (_, k) => s.guestLevels - k),
    );
    // Where the host page is at least as large as the guest's, the shadow walk is as long as the guest walk.
    if (SKIP[s.hostPage] >= SKIP[s.guestPage]) assert.equal(w.refs.length, gOf(s));
    // The host table's depth does not matter to a shadow walk.
    assert.equal(m.walk({ ...s, hostLevels: s.hostLevels === 4 ? 5 : 4 }).refs.length, expect);
  }
});

test("idealized caching of guest table translations leaves g + h references", () => {
  for (const s0 of all) {
    const s = { ...s0, cached: true };
    const w = m.walk(s);
    const g = gOf(s);
    const h = hOf(s);
    assert.equal(w.refs.length, g + h);
    assert.equal(w.saved.length, g * h);
    assert.equal(w.refs.length + w.saved.length, g + (g + 1) * h);
    assert.ok(w.saved.every((x) => x.kind === "host" && x.col < g));
    assert.deepEqual(
      shape(w.refs),
      reference(s).filter(([kind, col]) => kind === "guest" || col === g),
    );
  }
});

test("render: one panel per configuration, every reference numbered, no controls", () => {
  const html = r.render({});
  assert.equal(html, r.render({}));
  assert.match(html, /<figure class="nw"/);
  assert.doesNotMatch(html, /undefined|NaN|—/);
  assert.doesNotMatch(html, /<(button|input|select)\b/);
  assert.doesNotMatch(html, /\sid="/);
  assert.equal((html.match(/<section class="nw-panel /g) || []).length, r.PANELS.length);
  // Each panel numbers exactly its walk's references, 1 to n, and marks the saved ones.
  const panels = html.split('<section class="nw-panel ').slice(1);
  r.PANELS.forEach((p, i) => {
    const w = m.walk(m.PRESETS[p.key]);
    const nums = [...panels[i].matchAll(/class="nw-cell nw-(?:host|guest|shadow)">(\d+)</g)].map((x) => Number(x[1]));
    assert.deepEqual(nums.sort((a, b) => a - b), Array.from({ length: w.refs.length }, (_, k) => k + 1), p.key);
    assert.equal((panels[i].match(/nw-saved/g) || []).length, w.saved.length, p.key);
    assert.match(panels[i], new RegExp(`<b>${w.refs.length}</b> references`));
  });
  assert.deepEqual(
    r.PANELS.map((p) => m.walk(m.PRESETS[p.key]).refs.length),
    [24, 15, 8, 4],
  );
  assert.match(r.render({ caption: "a <b> & c" }), /<figcaption>a &lt;b&gt; &amp; c<\/figcaption>/);
});

test("grid: cells sit where the walk reads them", () => {
  const w = m.walk(m.PRESETS.full);
  // 5 columns by 4 host rows plus the guest row: 24 numbered cells and one empty corner.
  const html = r.grid(w);
  assert.equal((html.match(/class="nw-cell nw-(host|guest)/g) || []).length, 24);
  assert.equal((html.match(/nw-none/g) || []).length, 1);
  assert.match(html, /--nw-cols: 5/);
  // Row-major order of the cells matches the reference order read column by column.
  const cells = [...html.matchAll(/class="nw-cell nw-(host|guest)">(\d+)</g)].map((x) => Number(x[2]));
  const cols = w.g + 1;
  const rows = w.h + 1;
  for (let c = 0; c < cols; c++) {
    const column = [];
    for (let k = 0; k < rows; k++) {
      if (k === rows - 1 && c === cols - 1) continue; // the empty corner under the data column
      column.push(cells[k * cols + c]);
    }
    for (let k = 1; k < column.length; k++) assert.equal(column[k], column[k - 1] + 1, `column ${c} reads top to bottom`);
  }
  const cached = r.grid(m.walk(m.PRESETS.cached));
  assert.equal((cached.match(/nw-saved/g) || []).length, 16);
  const five = r.grid(m.walk(m.PRESETS.five));
  assert.match(five, /--nw-cols: 6/);
  assert.equal((five.match(/nw-rh/g) || []).length, 6);
});

test("formula text", () => {
  assert.match(r.formula(m.walk(m.PRESETS.full)), /4 \+ 5 × 4 = 24/);
  assert.match(r.formula(m.walk(m.PRESETS.huge)), /3 \+ 4 × 3 = 15/);
  assert.match(r.formula(m.walk(m.PRESETS.cached)), /g \+ h = 4 \+ 4 = 8, of 24/);
  assert.match(r.formula(m.walk(m.PRESETS.shadow)), /Nested paging at these settings: 24/);
  const mixed = m.walk({ ...m.PRESETS.shadow, guestPage: "2m", hostPage: "4k" });
  assert.match(r.formula(mixed), /4 KiB leaf, the smaller/);
  for (const s of all) {
    for (const mode of ["nested", "shadow"]) {
      for (const cached of [false, true]) assert.doesNotMatch(r.formula(m.walk({ ...s, mode, cached })), /—|!|undefined|NaN/);
    }
  }
});
