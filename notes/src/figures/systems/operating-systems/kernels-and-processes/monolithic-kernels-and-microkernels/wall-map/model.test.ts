import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MOVABLE, PARTS, REGIONS, entries, parse, reach, read, space, switches, type Part, type Region, type Space, type State } from "./model.ts";

const all: State[] = [];
for (let bits = 0; bits < 8; bits++)
  for (const iommu of [false, true])
    for (const bug of PARTS) all.push({ out: MOVABLE.filter((_, i) => bits & (1 << i)), iommu, bug });

const EXPERIMENTS = new URL("../../../../../../../content/systems/operating-systems/kernels-and-processes/components-experiments/", import.meta.url);

test("counts match the closed form", () => {
  for (const s of all) {
    const fs = Number(s.out.includes("fs"));
    const driver = Number(s.out.includes("driver"));
    const steps = read(s);
    assert.equal(switches(steps), 2 * fs + 2 * driver);
    assert.equal(entries(steps), 1 + 2 * fs + driver);
    assert.equal(steps[0].in, "program");
    assert.equal(steps.at(-1)!.in, "program");
    // The kernel stands between any two processes, and the code runs in call order.
    steps.forEach((x, i) => i && assert.notEqual(x.in === "kernel", steps[i - 1].in === "kernel"));
    for (const x of steps) for (const p of x.runs) assert.equal(space(s, p), x.in);
  }
});

// A machine with one page per part. A processor's store goes through the page
// table of the space it runs in, the disk's through the IOMMU's table if any.
test("reach equals trying a store to every page", () => {
  for (const s of all) {
    const home = (r: Region): Space => (r === "core" ? "kernel" : space(s, r));
    const table = (who: Space): Set<Region> => new Set(REGIONS.filter((r) => who === "kernel" || home(r) === who));
    const cpu = table(home(s.bug));
    const disk = s.bug !== "driver" ? new Set<Region>() : s.iommu ? table(home("driver")) : new Set(REGIONS);
    const got = reach(s);
    for (const page of REGIONS) {
      if (cpu.has(page)) assert.equal(got[page], "pointer");
      else if (disk.has(page)) assert.equal(got[page], "disk");
      else assert.equal(got[page], null);
    }
  }
});

test("one arrangement confines the driver with the fewest switches", () => {
  const good = all.filter((s) => s.bug === "driver" && Object.values(reach(s)).filter(Boolean).length === 1);
  const least = Math.min(...good.map((s) => switches(read(s))));
  assert.equal(least, 2);
  for (const s of good.filter((g) => switches(read(g)) === least)) assert.ok(s.iommu && s.out.includes("driver") && !s.out.includes("fs"));
});

test("the model agrees with the recorded stray writes", () => {
  const lines = readFileSync(new URL("stray.txt", EXPERIMENTS), "utf8").split("\n");
  const hit = (way: string) => lines.find((l) => l.startsWith(way))!.endsWith("OOPS");
  const program = (state: string) => reach(parse(state)).program;
  assert.equal(hit("pointer in a process"), program("driver iommu") !== null);
  assert.equal(hit("pointer in the kernel"), program("") === "pointer");
  assert.equal(hit("address for a device"), program("driver") === "disk");
});

test("the model agrees with the timed file system: the reader sleeps once a read", () => {
  const runs = readFileSync(new URL("wall.jsonl", EXPERIMENTS), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const sleeps = (where: string) => runs.find((r) => r.where === where && r.bytes === 4096).switches_per_read;
  assert.equal(2 * sleeps("kernel"), switches(read(parse(""))));
  assert.equal(2 * sleeps("process"), switches(read(parse("fs"))));
});

test("states from the text parse", () => {
  const s = parse("driver iommu bug:net");
  assert.deepEqual(s, { out: ["driver"], iommu: true, bug: "net" as Part });
  assert.deepEqual(parse(""), { out: [], iommu: false, bug: "driver" });
});
