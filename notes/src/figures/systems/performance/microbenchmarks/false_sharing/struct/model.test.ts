import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { FIELDS, ROWS, bytes, declare, lines, parse, quiet, type Layout } from "./model.ts";

const every: Layout[] = Array.from({ length: ROWS ** FIELDS.length }, (_, n) => FIELDS.map((_, i) => Math.floor(n / ROWS ** i) % ROWS));

const gcc = spawnSync("gcc", ["--version"]).status === 0;
test("gcc puts every field where the figure draws it", { skip: !gcc && "no gcc here" }, () => {
  // Every layout once, up to which lines are left empty.
  const seen = new Map<string, Layout>();
  for (const at of every) seen.set(declare(at), at);
  const source = [...seen.values()].map((at, n) => {
    const used = [...new Set(at)].sort();
    const place = lines(at).flatMap(({ fields }) => fields.map((i, k) => `_Static_assert(offsetof(struct s${n}, ${FIELDS[i]!.name}) == ${used.indexOf(at[i]!) * 64 + k * 8}, "");`));
    return `${declare(at, `s${n}`)}\n${place.join("\n")}\n_Static_assert(sizeof(struct s${n}) == ${bytes(at)}, "");`;
  });
  const out = spawnSync("gcc", ["-std=c11", "-fsyntax-only", "-x", "c", "-"], { input: `#include <stdalign.h>\n#include <stddef.h>\n#include <stdint.h>\n${source.join("\n")}\n`, encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr?.slice(0, 600));
});

test("a line waits exactly when some order of accesses takes it away for another field's sake", () => {
  // Reference: play every pair of accesses by the two threads and see whether the line has to move or be dropped.
  const acts = FIELDS.flatMap((f, i) => [...f.readers.map((t) => ({ i, t, w: false })), ...f.writers.map((t) => ({ i, t, w: true }))]);
  for (const at of every) for (const [line, { waits }] of lines(at).entries()) {
    const here = acts.filter((a) => at[a.i] === line);
    const taken = here.some((a) => here.some((b) => a.i !== b.i && a.t !== b.t && (a.w || b.w)));
    assert.equal(waits, taken);
  }
});

test("three lines are the least that keep everyone from waiting, and in one way only", () => {
  const good = every.filter(quiet);
  assert.equal(Math.min(...good.map(bytes)), 192);
  const groups = new Set(good.filter((at) => bytes(at) === 192).map((at) => lines(at).map((l) => l.fields.join("")).filter(Boolean).sort().join("|")));
  assert.deepEqual([...groups], ["01|24|35"]);
  assert.ok(!quiet(parse("000000")));
});
