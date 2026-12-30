import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ADDED, CHECKS, GOALS, look, LOSABLE, parse, start, type State } from "./model.ts";
import { render } from "./render.ts";

const root = new URL("../../../../../../../content/systems/security/red-and-blue/", import.meta.url);
const program = JSON.parse(readFileSync(new URL("trust-boundaries-experiments/results.json", root), "utf8")) as Record<string, string> & { goals: string[] };
const note = readFileSync(new URL("trust-boundaries.mdx", root), "utf8");
const bits = (s: State) => program.goals.map((g) => (g in look(s).can ? "1" : "0")).join("");

test("the map agrees with the program in all 1,024 states", () => {
  const { goals, ...states } = program;
  assert.deepEqual(goals, GOALS.map((g) => g.id));
  assert.equal(Object.keys(states).length, 1024);
  for (const [name, got] of Object.entries(states)) {
    const s = parse(name);
    assert.ok(s, name);
    assert.equal(bits(s), got, name);
  }
});

test("a check never makes things worse, and losing a part never makes them better", () => {
  for (const name of Object.keys(program).filter((k) => k !== "goals")) {
    const s = parse(name)!;
    const n = Object.keys(look(s).can);
    for (const c of ADDED) assert.ok(Object.keys(look({ ...s, added: [...s.added, c] }).can).every((g) => n.includes(g)));
    for (const p of LOSABLE) assert.ok(n.every((g) => g in look({ ...s, lost: [...s.lost, p] }).can));
  }
});

test("a check on a part of theirs never stands", () => {
  for (const p of LOSABLE) {
    const seen = look({ lost: [p], added: ADDED });
    for (const c of CHECKS.filter((x) => seen.theirs.includes(x.on))) assert.equal(seen.verdict[c.id], c.id === "login" && p !== "db" ? "yes" : "void");
  }
});

test("what the text says of single states", () => {
  assert.deepEqual(Object.keys(look(start).can), ["negative", "unpaid"]);
  assert.deepEqual(look(parse("/nights+signed")!).can, {});
  assert.equal(look(parse("pay/nights+signed")!).verdict.signed, "yes");
  assert.deepEqual(look(parse("laptop/nights+signed")!).theirs, ["browser", "server", "laptop", "db"]);
  assert.equal(Object.keys(look(parse("laptop/nights+signed")!).can).length, 5);
  // The administrator's login is asked for and given; the rest of the server is then theirs.
  const { verdict } = look(parse("laptop/nights+signed")!);
  assert.deepEqual([verdict.admin, verdict.login, verdict.nights, verdict.owner], ["yes", "yes", "void", "void"]);
  // One more check against a lost laptop: how many results each leaves.
  const left = (c: string) => Object.keys(look(parse(`laptop/nights+signed+${c}`)!).can).length;
  assert.deepEqual(["second", "norefund", "append"].map(left), [2, 4, 4]);
  assert.deepEqual(Object.keys(look(parse("laptop/all")!).can), ["read"]);
});

test("the table of lost parts", () => {
  const rows = note.split("| Compromised part |")[1].split("\n").slice(2, 7).map((r) => r.split("|").map((c) => c.trim()));
  (["pay", "server", "db", "log", "laptop"] as const).forEach((p, i) => {
    const none = Object.keys(look({ lost: [p], added: ["nights", "signed"] }).can).length;
    const all = Object.keys(look({ lost: [p], added: ADDED }).can).length;
    assert.equal(rows[i][2], String(none), p);
    assert.equal(rows[i][3], String(all), p);
  });
});

test("every phrase in the note names a state", () => {
  const states = [...note.matchAll(/<Try on="map" do="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(states.length >= 3);
  for (const s of states) assert.ok(parse(s), s);
  assert.equal(parse("browser/"), null);
  assert.equal(parse("/page"), null);
});

test("the markup before any script has every part and check, with its controls off", () => {
  const html = render(start, true);
  assert.equal((html.match(/<section/g) ?? []).length, 6);
  assert.equal((html.match(/data-check=/g) ?? []).length, 5);
  assert.equal((html.match(/<button/g) ?? []).length, (html.match(/ disabled>/g) ?? []).length);
});
