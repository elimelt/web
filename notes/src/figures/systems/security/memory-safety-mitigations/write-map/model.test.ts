import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./map.json" with { type: "json" };
import { BUILDS, FRAME, LAST, kind, letter, predict, runs, said, why, type Build, type Mode } from "./model.ts";
import { render } from "./render.ts";

const MODES: Mode[] = ["copy", "index"];

test("the rule each build follows gives every recorded cell", () => {
  let cells = 0;
  for (const { id } of BUILDS) for (const mode of MODES) for (let at = 0; at <= LAST; at++, cells++) assert.equal(predict(id, mode, at), letter(id, mode, at), `${id} ${mode} ${at}`);
  assert.equal(cells, 1022);
});

test("the figure prints what the recorded runs printed", () => {
  assert.equal(data.said.length, 70);
  for (const [build, mode, at, lines] of data.said as [Build, Mode, number, string[]][]) assert.deepEqual(said(build, mode, at), lines, `${build} ${mode} ${at}`);
});

test("cells that varied differ only because the byte already was an A", () => {
  for (const [build, mode, at, seen] of data.rare as [Build, Mode, number, Record<string, number>][]) {
    assert.equal(mode, "index");
    assert.ok((at > 24 && at < 32) || (at > 40 && at < 48), `${build} ${at}`);
    assert.ok(seen["."] <= 4);
    assert.match(why(build, mode, at), /already an A/);
  }
});

test("claims in the text", () => {
  for (const b of ["none", "canary", "fortify", "distro", "ubsan", "asan"] as Build[]) for (let at = 16; at < 20; at++) assert.equal(kind(b, "copy", at), "wrong");
  assert.equal(kind("canary", "copy", 24), "wrong-canary");
  assert.equal(kind("distro", "index", 40), "crash");
  for (const b of ["ubsan", "rust"] as Build[]) for (let at = 16; at <= LAST; at++) assert.equal(kind(b, "index", at), "stopped");
  assert.equal(kind("asan", "index", 64), "quiet");
});

test("frame and strips cover each offset once", () => {
  FRAME.forEach((f, i) => assert.equal(f.from, i ? FRAME[i - 1].to + 1 : 0));
  for (const { id } of BUILDS) for (const mode of MODES) assert.equal(runs(id, mode).reduce((n, [a, b]) => n + b - a + 1, 0), LAST + 1);
  assert.ok(render().includes("role=16705"));
});
