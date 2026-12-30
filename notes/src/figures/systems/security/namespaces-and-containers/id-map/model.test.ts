import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { access, created, FILES, shown, subject, validate, type Line, type RawLine, type Writer } from "./model.ts";
import { draw, rawLines } from "./render.ts";

const file = new URL("../../../../../../content/systems/security/namespaces-and-containers-experiments/uidmap.json", import.meta.url);
interface Case { lines: number[][] | null; writer: Writer; uid_map: string; installed: number[][]; became_root: boolean; uid_inside: number; new_inside: number; new_outside: number; files: { inside: number; write: string; chown: string }[] }
const recorded: { files: unknown[]; cases: Case[] } = JSON.parse(readFileSync(file, "utf8"));
const mapOf = (c: Case): Line[] => {
  if (!c.lines) return [];
  const v = validate(c.lines.map((l) => l.map(String) as RawLine), c.writer);
  assert.equal(v.ok ? "ok" : v.errno, c.uid_map, JSON.stringify(c.lines));
  return v.ok ? v.map : [];
};

test("107 maps: taken or refused, owners, writes and new files as Linux 6.18 had them", () => {
  assert.equal(recorded.cases.length, 107);
  assert.deepEqual(recorded.files, FILES);
  for (const c of recorded.cases) {
    const map = mapOf(c);
    const label = `${c.writer} ${JSON.stringify(c.lines)}`;
    assert.equal(subject(map).root, c.became_root, label);
    assert.equal(subject(map).inside, c.uid_inside, label);
    FILES.forEach((f, i) => {
      const a = access(map, f);
      assert.deepEqual([a.inside, a.write, a.chown], [c.files[i].inside, c.files[i].write, c.files[i].chown], `${label} ${f.name}`);
    });
    assert.deepEqual([created(map).inside, created(map).outside], [c.new_inside, c.new_outside], label);
  }
});

test("what the text says of the figure", () => {
  const map = (text: string, w: Writer) => { const v = validate(rawLines(text), w); return v.ok ? v.map : null; };
  assert.equal(map("0 1000 2", "self"), null);
  assert.ok(map("0 1000 2", "root"));
  assert.equal(shown(map("0 1000 1", "self")!, 0), 65534);
  const wide = map("0 1000 1\n1 100000 65536", "root")!;
  assert.equal(shown(wide, 100000), 1);
  assert.equal(created(wide).outside, 1000);
  const remap = map("0 100000 65536", "root")!;
  assert.equal(created(remap).outside, 100000);
  assert.equal(shown(remap, 101000), 1000);
  assert.equal(access(remap, FILES[3]).write, "ok");
  assert.equal(access(map("0 0 1", "root")!, FILES[1]).write, "ok");
});

test("odd input gets an answer", () => {
  for (const t of ["", "\n\n", "0 1000", "a b c", "0 1000 1 1", "-1 0 1", "0 1000 1\n".repeat(400), "9".repeat(5000)]) assert.equal(draw(t, "root").ok, false, t.slice(0, 20));
  assert.ok(!draw("<b> x y", "self").status.includes("<b> x"));
});
