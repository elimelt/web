// Checks the user-namespace capability model against Linux 6.18 itself:
// nscap.jsonl beside the note holds what setns(CLONE_NEWUSER) and a 0600
// open returned for each subject (written by nscap.c). Also checks that the
// subjects' set-up steps are ones the model allows, a few properties of the
// walk, and that every caller and operation renders.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/ns-capable/model.ts");
const r = await load("components/ns-capable/render.ts");
const d = await load("components/ns-capable/data.ts");
const rows = readFileSync(
  new URL("../../../../content/systems/security/namespaces-and-containers-experiments/nscap.jsonl", import.meta.url),
  "utf8",
)
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));

const opKey = (row) => (row.test === "setns" ? `setns-${row.target}` : `read-${row.file.match(/owned(\d+)$/)[1]}`);

test("data.ts holds exactly the recorded rows", () => {
  assert.equal(rows.length, 32);
  assert.deepEqual(
    d.RECORDED,
    rows.map((row) => [row.test === "setns" ? "setns" : "read", row.subject, row.test === "setns" ? row.target : row.file.match(/owned(\d+)$/)[1], row.errno]),
  );
});

test("the model returns the kernel's errno for every recorded row", () => {
  const seen = new Set();
  for (const row of rows) {
    const c = m.CALLERS.find((x) => x.label === row.subject);
    assert.ok(c, row.subject);
    const o = m.run(c.key, opKey(row));
    assert.equal(o.errno, row.errno, `${row.subject} ${row.test} ${row.target ?? row.file}`);
    assert.equal(m.recorded(c.key, opKey(row)), row.errno);
    seen.add(o.result);
  }
  // The rows exercise every answer the model can give.
  assert.deepEqual([...seen].sort(), ["EACCES", "EINVAL", "EPERM", "granted"]);
});

test("every setns a subject's set-up makes is one the model allows", () => {
  for (const c of m.CALLERS) {
    for (const [from, target] of c.joins) {
      const o = m.run(from, `setns-${target}`);
      assert.equal(o.result, "granted", `${c.label}: ${from} joins ${target}`);
    }
  }
});

test("the walk follows cap_capable's rules", () => {
  for (const c of m.CALLERS) {
    for (const t of m.NS_ORDER) {
      for (const cap of ["CAP_SYS_ADMIN", "CAP_DAC_OVERRIDE"]) {
        const w = m.capable(c, t, cap);
        // Each step moves one level up, from the target, and only the last decides.
        w.steps.forEach((s, i) => {
          assert.equal(m.NS[s.ns].level, m.NS[t].level - i);
          assert.equal(s.tone === "move", i < w.steps.length - 1);
        });
        // A capability in the caller's own namespace is just the effective set.
        if (t === c.ns) assert.equal(w.granted, m.hasCap(c, cap));
        // A namespace that is not a descendant of the caller's is out of reach.
        let up = t;
        while (up && up !== c.ns) up = m.NS[up].parent;
        if (!up) assert.equal(w.granted, false, `${c.label} ${t}`);
        // With every capability, the caller reaches all of its descendants.
        if (up && c.caps === "all") assert.equal(w.granted, true);
      }
    }
  }
});

test("the uid mappings match the maps nscap.c wrote", () => {
  assert.equal(m.inside("U1", 1000), 0);
  assert.equal(m.inside("U1", 0), null);
  assert.equal(m.inside("U2", 1000), 0);
  assert.equal(m.inside("W", 100005), 5);
  assert.equal(m.inside("W", 165535), 65535);
  assert.equal(m.inside("W", 165536), null);
  assert.equal(m.inside("init", 2000), 2000);
});

test("every caller and operation renders, with no em dash, and the presets agree with the kernel", () => {
  for (const p of m.PRESETS) {
    const html = r.render({ preset: p.key });
    assert.match(html, /^<figure class="nsc"[\s\S]*<\/figure>$/);
    assert.ok(!html.includes("\u2014"));
    assert.match(html, / disabled>/);
    const k = m.recorded(p.caller, p.op);
    assert.notEqual(k, undefined, p.key);
    assert.match(r.answer(m.run(p.caller, p.op)), /, the same<\/span>$/);
  }
  assert.equal(r.render({ preset: "nonsense" }), r.render({ preset: "owner" }));
  for (const c of m.CALLERS) {
    for (const o of m.OPS) {
      const out = m.run(c.key, o.key);
      for (let s = 0; s < out.steps.length; s++) {
        const parts = [r.treeSvg(out, s), r.answer(out), r.cred(out), r.stepRows(out, s), r.stepLabel(out, s)].join("");
        assert.ok(!parts.includes("\u2014"));
        assert.ok(!parts.includes("undefined"));
      }
    }
  }
});

test("tree labels fit their boxes and do not collide", () => {
  for (const c of m.CALLERS) {
    for (const o of m.OPS) {
      const svg = `<svg viewBox="0 0 ${r.VIEW.w} ${r.VIEW.h}">${r.treeSvg(m.run(c.key, o.key), 0)}</svg>`;
      // The stylesheet's sizes at every width (the SVG scales; the text does not change size in viewBox units).
      for (const sizes of [{ "nsc-name": 12, "nsc-line": 12, "nsc-tag": 11 }]) {
        const boxes = texts(svg, sizes);
        assert.equal(boxes.length, 12 + (c.ns === o.target ? 1 : 2) - (o.kind === "read" ? 1 : 0));
        assert.deepEqual(overflow(boxes, viewBox(svg)), []);
        assert.deepEqual(overlaps(boxes, 1), []);
        // Each label fits its box: text starts 11 units in, and the tag ends 7 units before the edge.
        for (const b of boxes) assert.ok(b.x2 - b.x1 <= r.BOX.w - 14, b.label);
      }
    }
  }
});
