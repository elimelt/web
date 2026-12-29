import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fate, lines, missing, names, sessions, verdict } from "./model.ts";
import { outHtml, pageHtml } from "./render.ts";

test("every session gets the versions that PostgreSQL returned to it", () => {
  for (const n of names) {
    const ours = lines.filter((l) => verdict(l, n).seen).map((l) => l.lp).sort();
    assert.deepEqual(ours, sessions[n].returned.map((r) => r.lp).sort(), n);
  }
});

test("each session sees exactly one version of each account", () => {
  for (const n of names) assert.deepEqual(lines.filter((l) => verdict(l, n).seen).map((l) => l.name).sort(), ["checking", "savings", "travel"]);
});

test("the figure's surprises are in the recording", () => {
  assert.equal(fate[745], "committed");
  assert.match(missing(745, sessions.B)!, /still running/);
  assert.equal(missing(747, sessions.B), null);
  assert.equal(sessions.C.snapshot, sessions.D.snapshot);
  assert.notDeepEqual(sessions.C.returned, sessions.D.returned);
});

test("mistakes are marked only when something was picked", () => {
  assert.doesNotMatch(pageHtml({ who: "B", picks: new Set(), ran: true }), /sp-wrong/);
  const html = pageHtml({ who: "B", picks: new Set([4]), ran: true });
  assert.equal(html.match(/you picked it/g)?.length, 1);
  assert.equal(html.match(/you left it out/g)?.length, 3);
  assert.equal(outHtml({ who: "B", picks: new Set(), ran: false }), "");
});

const note = new URL("../../../../../../content/systems/databases/mvcc-snapshot-isolation.mdx", import.meta.url);
test("the page printed in the note is the recorded one", () => {
  const text = readFileSync(note, "utf8");
  for (const l of lines) {
    const row = `${l.name.padEnd(8)} ${String(l.balance).padStart(7)}  ${String(l.xmin).padStart(4)} ${String(l.xmax).padStart(4)}`;
    assert.ok(text.includes(`\n${row}\n`), row);
  }
  assert.ok(text.includes(sessions.A.snapshot));
});
