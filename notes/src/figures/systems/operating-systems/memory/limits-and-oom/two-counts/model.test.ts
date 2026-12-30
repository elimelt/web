import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NAMES, closest, order, run, type Case, type Kind } from "./model.ts";
import { FIRST, lines, render } from "./render.ts";

const file = new URL("../../../../../../../content/systems/operating-systems/memory/limits-and-oom-experiments/results/victims.tsv", import.meta.url);
const rows = readFileSync(file, "utf8").trim().split("\n").slice(1).map((l) => l.split("\t"));
const caseOf = (r: string[]): Case => ({ kind: r[1] as Kind, mb: [+r[2], +r[4]], adj: [+r[3], +r[5], +r[6]], group: r[7] === "1" });

test("names the victims of every recorded case, in the kernel's order", () => {
  assert.ok(rows.length > 300);
  let ties = 0;
  for (const r of rows) {
    const o = run(caseOf(r));
    const real: string[] = [];
    for (const k of r[8] === "-" ? [] : r[8].split(/\s+/)) if (!real.includes(k.split("@")[0])) real.push(k.split("@")[0]);
    const want: string[] = order(o);
    if (closest(o) < 0.05 && real[0] !== want[0]) {
      // two processes of the same size: a page more or less decides
      ties++;
      continue;
    }
    if (r[7] === "1") {
      // a group kill is logged in the order of the group's list, after the one chosen
      assert.equal(real[0], want[0], r.join(" "));
      assert.deepEqual([...real].sort(), [...want].sort(), r.join(" "));
    } else assert.deepEqual(real, want, r.join(" "));
    assert.equal({ dead: "job dead", through: "through", refused: "refused", stuck: "stuck" }[r[9]], o.end, r.join(" "));
  }
  assert.equal(ties, 1);
});

test("job's megabytes at the first kill match, up to what it got before the log was read", () => {
  for (const r of rows) {
    if (r[8] === "-") continue;
    const at = Number(r[8].split(" ")[0].split("@")[1]);
    const late = at - run(caseOf(r)).moments[0].got;
    assert.ok(late >= -2 && late <= 10, r.join(" "));
  }
});

test("the charge never passes the limit, and every state draws", () => {
  for (const kind of ["own", "shm", "map", "disk", "pipe"] as const)
    for (const a of [-1000, -300, 0, 400, 1000])
      for (const group of [false, true])
        for (const mb of [[10, 10], [140, 100], [70, 70]] as [number, number][]) {
          const c: Case = { kind, mb, adj: [0, a, -a], group };
          const o = run(c);
          assert.ok(o.moments.length <= 3);
          for (const m of [...o.moments, o.after]) assert.ok(m.charged.reduce((x, y) => x + y, 0) <= 256.01);
          assert.equal(lines(c, o).length, o.moments.length + 1);
          assert.doesNotMatch(render(c, o.moments.length), /NaN|undefined/);
        }
});

test("what the text says about the opening and its variants", () => {
  assert.deepEqual(order(run(FIRST)), ["server", "helper", "job"]);
  assert.deepEqual(order(run({ ...FIRST, adj: [0, 0, 400] })), ["job"]);
  assert.deepEqual(order(run({ ...FIRST, adj: [0, 0, 300] }))[0], "server");
  assert.deepEqual(order(run({ ...FIRST, kind: "own" })), ["job"]);
  assert.deepEqual(order(run({ ...FIRST, kind: "own", mb: [120, 40] }))[0], "server");
  assert.deepEqual(order(run({ ...FIRST, kind: "disk" })), []);
  assert.equal(order(run({ ...FIRST, group: true })).length, NAMES.length);
});
