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

test("a yes never moves a deadline later", () => {
  for (let i = 0; i < 16; i++) {
    const f = { listed: !!(i & 8), reachable: !!(i & 4), auto: !!(i & 2), total: !!(i & 1) };
    for (const k of ["listed", "reachable", "auto", "total"] as const) assert.ok(days(due({ ...f, [k]: true })) <= days(due({ ...f, [k]: false })));
  }
});

test("claims in the text", () => {
  assert.equal(ids(""), "gateway shop laptops films site archive badges");
  assert.equal(FINDINGS[0].id, "films");
  assert.equal(one("", "films"), "60");
  assert.equal(one("", "gateway"), "3+");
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
