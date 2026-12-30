import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { cursor, high, visible, xOf } from "./lab2-wave/model.ts";
import { rows, shown } from "./two-verdicts/model.ts";

const dir = new URL("../../../../../content/hardware/digital-design/", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, dir), "utf8");
const { lab2, check, mistakes } = JSON.parse(read("quartus-workflow-experiments/results.json"));

/** Settings in a row become one stretch of the picture. */
const stretches = (settings: number[]) => settings
  .filter((s) => s > visible[0] && s < visible[1])
  .reduce<number[][]>((all, s) => {
    const last = all.at(-1);
    if (last && last[1] === s) last[1] = s + 1; else all.push([s, s + 1]);
    return all;
  }, []).map((r) => r.map(xOf));

test("the screenshot shows what the bench gives when it is run again", () => {
  for (const name of ["d1", "d2", "led0"] as const) {
    const ran = stretches(lab2[name]);
    assert.equal(ran.length, high[name].length, name);
    ran.flat().forEach((x, i) => assert.ok(Math.abs(x - high[name].flat()[i]) < 2.5, `${name}: ${x}`));
  }
  assert.ok(xOf(68) < cursor && cursor < xOf(69));
  assert.equal(Math.round(visible[1] - visible[0]), 60);
  assert.equal(lab2.settings, 256);
  assert.deepEqual(lab2.led0, [0b01000100]);
});

test("the checking lines are silent for lab2 and speak when & becomes |", () => {
  assert.equal(check.right, 0);
  assert.equal(check.withOr, 30);
});

test("every mistake runs, and is built, warned about or refused as the table says", () => {
  assert.equal(rows.length, Object.keys(mistakes).length);
  for (const r of rows) {
    const { simulator, synthesizer } = mistakes[r.file];
    assert.ok(simulator.compiles, r.file);
    // Yosys only warns where Quartus stops with 10028, and says nothing of a latch from @(*).
    assert.equal(synthesizer.builds, r.file !== "latch-comb", r.file);
    const code = shown(read(`quartus-workflow-experiments/mistakes/${r.file}.sv`));
    assert.ok(code.split("\n").every((l) => l.length <= 32), r.file);
  }
  const says = (f: string) => mistakes[f].simulator.says.join("; ");
  assert.equal(says("latch-comb"), "en=1 d=1 q=1; en=0 d=0 q=1");
  assert.equal(says("latch-star"), says("latch-comb"));
  assert.match(says("short-list"), /a=1 b=1 y=0$/);
  assert.match(says("misspelled"), /carry=x y=x/);
  assert.match(says("wrong-gate"), /d1=1 d2=0 y=1/);
  assert.deepEqual(mistakes["short-list"].synthesizer.cells, { $_AND_: 1 });
  assert.ok(Object.keys(mistakes["latch-star"].synthesizer.cells).some((c) => c.startsWith("$_DLATCH")));
});

test("runlab.do compiles files that exist, bench last, and loads that bench", () => {
  const script = read("quartus-workflow-experiments/runlab.do");
  const files = [...script.matchAll(/^vlog "\.\/(.+)"$/gm)].map((m) => m[1]);
  assert.deepEqual(files, ["two.sv", "lab2.sv", "lab2_tb.sv"]);
  for (const f of files) assert.ok(existsSync(new URL(`labs/${f}`, dir)) || existsSync(new URL(`quartus-workflow-experiments/${f}`, dir)), f);
  assert.match(script, /^vsim .* lab2_tb$/m);
  assert.match(script, /^do lab2_wave\.do$/m);
});
