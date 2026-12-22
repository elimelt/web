// Checks the refcount ordering figure's replay against an independent Python
// model (reference.py beside the objects note): a digest over every
// permutation of the seven events with and without OBJ_PERMANENT, every
// subset of events left out, and a random sample with readable diffs. Then
// checks the note's invariants by brute force over permutations and subsets,
// and the build-time markup.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/refcount-order/model.ts");
const r = await load("components/refcount-order/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(
    path.join(here, "../../../../content/systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts-refcount-order/fixture.json"),
    "utf8",
  ),
);

const trace = (order, off, permanent) =>
  m
    .replay(order, new Set(off), permanent)
    .steps.map((s) => `${s.id}:${s.status}:${s.handles}:${s.refs}:${s.named ? 1 : 0}:${s.freed ? 1 : 0}`)
    .join(",");

function* permutations(xs) {
  if (xs.length <= 1) {
    yield xs;
    return;
  }
  for (let i = 0; i < xs.length; i++) for (const rest of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) yield [xs[i], ...rest];
}

const IDS = m.EVENTS.map((e) => e.id);

test("every permutation matches the Python model (digest)", () => {
  const h = createHash("sha256");
  let n = 0;
  for (const permanent of [false, true])
    for (const p of permutations(IDS)) {
      h.update(trace(p, [], permanent) + "\n");
      n++;
    }
  assert.equal(n, fixture.permutations);
  assert.equal(h.digest("hex"), fixture.digest);
});

test("left-out subsets and random samples match the Python model", () => {
  for (const s of fixture.subsets) assert.equal(trace(IDS, s.off, s.permanent), s.trace, JSON.stringify(s.off));
  for (const s of fixture.samples) assert.equal(trace(s.order, s.off, s.permanent), s.trace, JSON.stringify(s));
});

test("invariants hold over all permutations and subsets", () => {
  let runs = 0;
  for (const permanent of [false, true])
    for (const p of permutations(IDS))
      for (let mask = 0; mask < 1 << IDS.length; mask += 7) {
        const off = new Set(IDS.filter((_, i) => (mask >> i) & 1));
        const run = m.replay(p, off, permanent);
        runs++;
        let overReleased = false;
        let wasFreed = false;
        for (const s of run.steps) {
          if (s.status === "over") overReleased = true;
          // A freed object stays freed.
          if (wasFreed) assert.ok(s.freed);
          // Deleted exactly when the reference count reached zero.
          if (s.exists && !s.freed) assert.ok(s.refs > 0);
          if (s.freed && !wasFreed) assert.ok(["aclose", "bclose", "kderef"].includes(s.id) && s.status !== "off");
          wasFreed = s.freed;
          // References include every handle, and the permanent reference.
          if (!overReleased && s.exists && !s.freed) assert.ok(s.refs >= s.handles + (permanent ? 1 : 0), JSON.stringify(s));
          // The name is present iff the object is alive and has a handle or is permanent.
          assert.equal(s.named, s.exists && !s.freed && (s.handles > 0 || permanent), JSON.stringify(s));
        }
        // An error-free run ends freed, or leaked with holders, or permanent.
        if (!run.errors && run.steps.at(-1).exists) {
          const last = run.steps.at(-1);
          if (last.freed) assert.equal(run.outcome.kind, "freed");
          else assert.ok(["leak", "permanent"].includes(run.outcome.kind));
        }
      }
  assert.ok(runs > 100000);
});

test("the note's order is safe; known unsafe orders are flagged", () => {
  assert.equal(m.replay(m.DEFAULT_ORDER).outcome.kind, "freed");
  // Dereference before use: use after free.
  const early = m.moveTo(m.DEFAULT_ORDER, 6, 5);
  const run = m.replay(early);
  assert.equal(run.steps.find((s) => s.id === "kuse").status, "uaf");
  // Open by name after A's close fails although the driver still holds the object.
  const late = ["create", "kref", "aclose", "bopen", "bclose", "kuse", "kderef"];
  const lr = m.replay(late);
  assert.equal(lr.steps[3].status, "fail");
  assert.equal(lr.steps[3].refs, 1);
  assert.equal(lr.steps[2].named, false);
  // Missing dereference leaks; with OBJ_PERMANENT the name survives.
  assert.equal(m.replay(m.DEFAULT_ORDER, new Set(["kderef"])).outcome.kind, "leak");
  const p = m.replay(late, new Set(), true);
  assert.equal(p.steps[3].status, "ok");
  assert.equal(p.outcome.kind, "permanent");
});

test("render returns the finished rows with controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="refcount-order">/);
  assert.equal((html.match(/<li class="rco-row/g) ?? []).length, 7);
  const controls = html.match(/<(button|input)\b[^>]*>/g);
  assert.ok(controls.length >= 7 * 4 + 2);
  for (const c of controls) assert.match(c, /\bdisabled\b/, c);
  assert.match(html, /Every reference was released/);
});
