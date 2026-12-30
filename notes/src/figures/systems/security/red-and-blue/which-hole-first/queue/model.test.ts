import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FINDINGS, days, due, parse, queue, type Due } from "./model.ts";
import { render, firstWords } from "./render.ts";

const official = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/security/red-and-blue/which-hole-first-experiments/bod-26-04.json", import.meta.url), "utf8"));
const ids = (state: string): string => queue(parse(state)).map((f) => f.id).join(" ");
const one = (state: string, id: string): Due => due(parse(state).find((f) => f.id === id)!);

test("all sixteen rows agree with CERT/CC's copy of the directive's table", () => {
  const words: Record<string, Due> = { FSU: "upgrade", "60D": "60", "14D": "14", "3D": "3", "3DF": "3+" };
  assert.equal(new Set(official.rows.map((r: string) => r.slice(0, 4))).size, 16);
  for (const row of official.rows) {
    const [k, outcome] = row.split(" ");
    assert.equal(due({ listed: k[0] === "Y", reachable: k[1] === "Y", auto: k[2] === "Y", total: k[3] === "T" }), words[outcome], row);
  }
});

test("the two tables in the text give the same deadlines", () => {
  const note = readFileSync(new URL("../../../../../../../content/systems/security/red-and-blue/which-hole-first.mdx", import.meta.url), "utf8");
  const words: Record<Due, string> = { "3+": "3 days", "3": "3 days", "14": "14 days", "60": "60 days", upgrade: "next upgrade" };
  const short: Record<Due, string> = { "3+": "3, look", "3": "3", "14": "14", "60": "60", upgrade: "next upgrade" };
  const rows = [...note.matchAll(/^\| ((?:Not l|L)isted), ((?:not )?reachable) \| (.*) \|$/gm)];
  assert.equal(rows.length, 4);
  for (const [, listed, reachable, cells] of rows)
    cells.split(" | ").forEach((cell, i) => assert.equal(cell, short[due({ listed: listed === "Listed", reachable: reachable === "reachable", auto: i >= 2, total: i % 2 === 1 })]));
  const lines: [string, boolean, boolean, boolean, boolean][] = [["Booking calendar", false, true, true, true], ["Mail server", true, true, false, false], ["Public wiki", false, true, true, false], ["Photo archive", false, true, false, true], ["Test copy of the wiki", false, false, true, false]];
  for (const [name, listed, reachable, auto, total] of lines) assert.match(note, new RegExp(`^\\| ${name} \\|.*\\| ${words[due({ listed, reachable, auto, total })]} \\|$`, "m"));
});

test("a yes never moves a deadline later", () => {
  for (let i = 0; i < 16; i++) {
    const f = { listed: !!(i & 8), reachable: !!(i & 4), auto: !!(i & 2), total: !!(i & 1) };
    for (const k of ["listed", "reachable", "auto", "total"] as const) assert.ok(days(due({ ...f, [k]: true })) <= days(due({ ...f, [k]: false })));
  }
});

test("claims in the text", () => {
  assert.equal(ids(""), "gateway laptops shop films site archive badges");
  assert.equal(FINDINGS[0].id, "films");
  assert.equal(one("", "films"), "60");
  assert.equal(one("", "gateway"), "3+");
  assert.equal(one("films:+reachable", "films"), "3");
  assert.equal(one("gateway:-reachable", "gateway"), "14");
  assert.equal(one("films:+listed", "films"), "3+");
  assert.ok(ids("films:+listed").startsWith("films"));
  assert.equal(firstWords(FINDINGS), "First: remote access gateway, 3 days and look for an intruder.");
});

test("every combination of boxes draws a full queue", () => {
  for (const f of FINDINGS) for (const a of ["+", "-"]) for (const b of ["+", "-"]) assert.equal(ids(`${f.id}:${a}reachable ${f.id}:${b}listed`).split(" ").length, 7);
  assert.equal(ids("nonsense gateway:+score"), ids(""));
  assert.ok(!/undefined|NaN/.test(render()));
});
