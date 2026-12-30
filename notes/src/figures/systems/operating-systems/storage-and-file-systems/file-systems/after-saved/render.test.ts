import assert from "node:assert/strict";
import { test } from "node:test";
import { PROGRAMS, SPAN, spans } from "./render.ts";

const kinds = (name: string) => spans(name).map((s) => s.config).join(" ");

test("each bar covers all the seconds and shows what the replay found", () => {
  for (const [name] of PROGRAMS) for (const run of [name, `${name}-raw`]) {
    const s = spans(run);
    assert.equal(s[0].from, 0);
    assert.equal(s.at(-1)!.to, SPAN);
    s.slice(1).forEach((x, i) => assert.equal(x.from, s[i].to));
    assert.equal(s.at(-1)!.config, "N6000");
  }
  assert.equal(kinds("rename-raw"), "O6000 empty N6000");
  assert.equal(kinds("rename-d-raw"), "empty N6000");
  assert.equal(kinds("rename-f-raw"), "O6000 N6000");
  assert.equal(kinds("rename-fd-raw"), "N6000");
  assert.equal(kinds("truncate-x"), "empty N6000");
});

test("the rounded seconds in the text", () => {
  const [old, empty] = spans("rename-raw");
  assert.equal(Math.round(old.to), 6);
  assert.equal(Math.round(empty.to - empty.from), 30);
});
