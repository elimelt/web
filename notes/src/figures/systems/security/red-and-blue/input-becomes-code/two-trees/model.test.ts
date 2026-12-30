// The figure's parser against the one in recipes.py, which was written
// another way, and the claims the text makes about the figure.
import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "../../../../../../../content/systems/security/red-and-blue/input-becomes-code-experiments/cases.json" with { type: "json" };
import { bound, isJoin, joined, outline, parse, plan, read, RECIPES, type Node } from "./model.ts";
import { render, said } from "./render.ts";

const list = (n: Node): unknown => (isJoin(n) ? [n.by, ...n.parts.map(list)] : [n.field.text, n.op.text, n.value.text]);
const see = (s: string) => { const st = read(s)!; return { st, left: joined(st), right: bound(st) }; };
const owners = (found: number[]) => new Set(found.map((i) => RECIPES[i][0]));

test("both parsers give the same tree, the same answer or the same error", () => {
  assert.ok(cases.length >= 700);
  for (const [place, typed, tree, found] of cases as [string, string, unknown, string[] | null][]) {
    const { left } = see(`${place} joined ${typed}`);
    if ("tree" in left.parsed) {
      assert.deepEqual(list(left.parsed.tree), tree, typed);
      assert.deepEqual(left.found.map((i) => RECIPES[i][1]), found, typed);
    } else {
      assert.equal(left.parsed.at, tree, typed);
      assert.equal(found, null, typed);
    }
  }
});

test("a passed value never changes the tree, and never reaches another member's recipes", () => {
  for (const [place, typed] of cases as [string, string, unknown, unknown][]) {
    const { right } = see(`${place} joined ${typed}`);
    assert.equal(outline(right.tree), place === "title" ? "(owner is and title has)" : "(owner is and year >)");
    for (const o of owners(right.found)) assert.equal(o, "mira");
  }
});

test("what the text says", () => {
  const first = see("title joined soup] or owner is [tove");
  assert.equal(outline((first.left.parsed as { tree: Node }).tree), "((owner is and title has) or owner is)");
  assert.deepEqual([...owners(first.left.found)], ["mira", "tove"]);
  assert.deepEqual(first.right.found, []);
  assert.equal(see("title joined soup").left.planned, true);

  const honest = see("title joined soup [old]");
  assert.deepEqual(honest.left.parsed, { at: 41 });
  assert.deepEqual(honest.right.found.map((i) => RECIPES[i][1]), ["Bean soup [old]"]);

  assert.equal(see("title cleaned soup] or owner is [tove").left.planned, true);
  assert.deepEqual(see("title cleaned soup [old]").left.found, []);
  const year = see("year cleaned 2020 or year > 0");
  assert.equal(year.left.planned, false);
  assert.equal(year.left.found.length, RECIPES.length);
  assert.equal(year.right.refused, true);
  assert.match(said(year.st), /^The filter had nothing to take out\. Not the planned tree/);
  assert.match(said(see("title cleaned soup [old]").st), /^The filter took out 2 characters\. The planned tree/);
  assert.doesNotMatch(said(honest.st), /filter/);
});

test("a joined query has no placeholders, a prepared one may", () => {
  assert.ok("at" in parse("title has ?"));
  assert.ok("tree" in parse("title has ?", true));
  assert.equal(outline(plan("title")), "(owner is and title has)");
});

test("the figure shows markup as text", () => {
  for (const s of ["title joined <b>&\"", "title joined x] or title has [<i>y</i>", "year joined <u>"]) {
    const page = render(read(s)!);
    assert.doesNotMatch(page, /<b>&(?!amp;)|<i>y|<u>/, s);
    assert.match(page, /&lt;/, s);
  }
});

test("long, empty and odd input still draws", () => {
  for (const typed of ["", " ", "a".repeat(60), "] and title has [".repeat(4), "🥣 soup", "]".repeat(60), "[".repeat(60)]) {
    for (const place of ["title", "year"]) assert.doesNotMatch(render(read(`${place} joined ${typed}`)!), /NaN|undefined/, typed);
  }
});
