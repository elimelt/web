import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { EDITS, flip, judge, moved, parse, STEPS, type EditId, type Say, type State } from "./model.ts";
import { render } from "./render.ts";

const say = (id: string, ...edits: EditId[]) => judge(STEPS.find((x) => x.id === id)!, new Set(edits));
const every: State[] = Array.from({ length: 2 ** EDITS.length }, (_, bits) => new Set(EDITS.filter((_, i) => bits & (1 << i))));

/** The same rules written once more, step by step instead of clause by clause. */
function byHand(id: string, s: State): Say {
  if (s.has("signer")) return "no";
  const table: Record<string, () => Say> = {
    login: () => "yes",
    browse: () => "yes",
    evening: () => (s.has("order") ? "ask" : "no"),
    staging: () => (s.has("staging") ? "yes" : "no"),
    pay: () => (s.has("payhost") && s.has("consent") ? "yes" : "no"),
    helpdesk: () => (s.has("helpdesk") ? "yes" : "no"),
    flood: () => "no",
    upload: () => "ask",
    record: () => (s.has("data") ? "ask" : "no"),
    intruder: () => "no",
  };
  return table[id]();
}

test("all 128 letters give each step the answer worked out by hand", () => {
  assert.equal(every.length, 128);
  for (const s of every) for (const step of STEPS) assert.equal(judge(step, s).say, byHand(step.id, s), `${step.id} with ${[...s]}`);
});

test("the letter as signed allows two of the ten steps", () => {
  assert.deepEqual(STEPS.filter((x) => judge(x, new Set()).say === "yes").map((x) => x.id), ["login", "browse"]);
  assert.deepEqual(STEPS.filter((x) => judge(x, new Set()).say === "ask").map((x) => x.id), ["upload"]);
});

test("naming the payment host changes nothing until its owner agrees", () => {
  assert.deepEqual(moved(new Set(), new Set(["payhost"])), []);
  assert.equal(say("pay").clause, 2);
  assert.equal(say("pay", "payhost").clause, 3);
  assert.equal(say("pay", "consent").clause, 2);
  assert.equal(say("pay", "payhost", "consent").say, "yes");
});

test("a second document that disagrees never allows anything", () => {
  for (const s of every) if (!s.has("order")) for (const m of moved(s, flip(s, "order"))) assert.equal(m.to, "ask");
});

test("nothing is allowed when the wrong person signs", () => {
  for (const s of every) if (s.has("signer")) for (const step of STEPS) assert.deepEqual([judge(step, s).say, judge(step, s).clause], ["no", 1]);
});

test("no step is allowed at a place that the printed clause 2 leaves out", () => {
  const name: Record<string, RegExp> = { shop: /shop\.kettles/, staging: /staging\.kettles/, pay: /pay\.larch/, helpdesk: /help desk, by telephone/ };
  for (const s of every) {
    const systems = render({ state: s }).match(/<b>Systems\.<\/b>(.*?)<div/s)![1];
    for (const step of STEPS) {
      if (judge(step, s).say !== "no") assert.match(systems, name[step.place], `${step.id} with ${[...s]}`);
    }
  }
});

test("the numbers beside the steps are the numbers of the printed clauses", () => {
  const names = [...render({ state: new Set() }).matchAll(/<li><b>([^<]+)\.<\/b>/g)].map((m) => m[1]);
  assert.deepEqual(names, ["Who", "Systems", "Other owners", "When", "How", "Customers' data", "Findings", "Stop and call"]);
  assert.deepEqual(["helpdesk", "evening", "upload", "record", "intruder"].map((id) => names[say(id).clause - 1]), ["Systems", "When", "How", "Customers' data", "Stop and call"]);
});

test("one clause that refuses is enough", () => {
  for (const s of every) for (const step of STEPS) if (judge(step, s).say === "yes") assert.equal(judge(step, s).clause, 0);
});

test("the figure says what the last edit did", () => {
  const with_ = (last: EditId, before: State = new Set()) => render({ state: flip(before, last), before, last });
  assert.match(with_("payhost"), /No step changes\./);
  assert.match(with_("staging"), /Step 4 changes from <b>not allowed<\/b> to <b>allowed<\/b>/);
  assert.match(with_("signer"), /No step is allowed\./);
  assert.match(render({ state: new Set() }), /2 allowed, 1 ask first, 7 not allowed/);
  assert.ok(render({ state: new Set() }, true).includes(" disabled"));
});

test("every phrase in the note names a state", () => {
  const url = new URL("../../../../../../../content/systems/security/red-and-blue/authorization-and-scope.mdx", import.meta.url);
  assert.ok(existsSync(url));
  const states = [...readFileSync(url, "utf8").matchAll(/<Try on="letter" do="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(states.length >= 3);
  for (const s of states) assert.ok(parse(s), s);
  assert.equal(parse("nope"), null);
  assert.equal(parse("as signed")!.size, 0);
});
