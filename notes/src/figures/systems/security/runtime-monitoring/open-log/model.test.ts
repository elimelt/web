import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LOG, named, parse, SENSORS, start, WAYS } from "./model.ts";
import { render } from "./render.ts";

const root = new URL("../../../../../../content/systems/security/", import.meta.url);
type Line = { len: number; name: string; lines: number } | null;
const recorded = readFileSync(new URL("runtime-monitoring-experiments/ways.jsonl", root), "utf8")
  .trim().split("\n").map((l) => JSON.parse(l) as { observer: string; way: string; result: string; same_file: boolean; log: Line | string });

test("the figure shows what the kernel recorded", () => {
  WAYS.forEach((w, i) => {
    for (const s of SENSORS) {
      const r = recorded.find((x) => x.way === w.id && x.observer === s.id)!;
      assert.equal(r.result, "ok");
      assert.equal(r.same_file, true, w.id);
      const line = r.log as Line;
      assert.equal(LOG[s.id][i], line === null ? null : line.len < 0 ? "" : line.name, `${s.id} on ${w.id}`);
      if (line) assert.equal(line.lines, 1, "one open, one line");
    }
  });
});

test("the counts in the text", () => {
  assert.deepEqual(SENSORS.map((s) => named(s.id)), [1, 3, 2, 8]);
});

test("every phrase in the note names a state", () => {
  const note = readFileSync(new URL("runtime-monitoring.mdx", root), "utf8");
  const states = [...note.matchAll(/<Try on="log" do="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(states.length >= 4);
  for (const s of states) assert.ok(parse(s), s);
  assert.equal(parse("nope"), null);
  assert.equal(parse("openat/nope"), null);
});

test("the log is on show from the start, for every sensor", () => {
  for (const { id } of SENSORS) {
    const html = render({ sensor: id });
    assert.ok(html.includes(`<b>${named(id)} of 8</b>`), id);
    assert.equal((html.match(/class="tick"/g) ?? []).length, named(id), id);
  }
  assert.ok(render(start, true).includes("<b>1 of 8</b>"));
});

test("the two tables in the text", () => {
  const note = readFileSync(new URL("runtime-monitoring.mdx", root), "utf8");
  const said = (observer: string, way: string) => {
    const { log } = recorded.find((x) => x.observer === observer && x.way === way)!;
    return log === null || log === "" ? "no line" : typeof log === "string" ? log : `\`${log.name}\``;
  };
  const rows = note.split("## What `security_file_open` doesn't log")[1].split("\n").filter((l) => l.startsWith("|")).slice(2, 8);
  ["hardlink", "chroot", "missing", "refused", "o_path", "kept"].forEach((way, i) => {
    const [, , openat, hook] = rows[i].split("|").map((c) => c.trim());
    assert.deepEqual([openat, hook], [said("openat", way), said("file_open", way)], way);
  });
  assert.equal(said("file_open", "handle_two_names"), "`/srv/notes`");

  const [watch, path] = ["audit -w FILE -p r", "audit -a always,exit -F path=FILE"];
  for (const w of WAYS) {
    const missed = w.id === "io_uring" || w.id === "handle";
    assert.equal(said(watch, w.id) === "no line", missed, w.id);
    assert.match(said(path, w.id), / inode=2 /);
    if (!missed) assert.match(said(watch, w.id), / inode=2 /);
  }
});
