import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOCK, PARTS, REQUESTS, least, permutations, serve } from "../src/figures/prompt-order/model.ts";

const free = PARTS.map((p) => p.id).filter((id) => id !== "message");

// The same rule done the long way: spell out every token and compare prompts token by token.
function byToken(order: string[], trim: boolean): number {
  const SIZE: Record<string, number> = { clock: 12, user: 160, tools: 900, rules: 600, message: 40 };
  const prompts = REQUESTS.map(({ user, turn }, r) =>
    order.flatMap((p) => {
      if (p === "history") return Array.from({ length: turn }, (_, i) => i).slice(trim ? -4 : 0).flatMap((i) => Array.from({ length: 240 }, (_, k) => `${user}${i}:${k}`));
      const who = p === "user" ? user : p === "clock" || p === "message" ? r : "";
      return Array.from({ length: SIZE[p] }, (_, k) => `${p}${who}:${k}`);
    }),
  );
  let computed = 0;
  prompts.forEach((prompt, r) => {
    let best = 0;
    for (const other of prompts.slice(0, r)) {
      let n = 0;
      while (n < prompt.length && prompt[n] === other[n]) n++;
      best = Math.max(best, n);
    }
    computed += prompt.length - Math.floor(Math.min(best, prompt.length - 1) / BLOCK) * BLOCK;
  });
  return computed;
}

test("every order costs what a token by token replay costs", () => {
  for (const order of permutations(free)) {
    for (const trim of [false, true]) assert.equal(serve([...order, "message"], trim).computed, byToken([...order, "message"], trim), `${order} ${trim}`);
  }
});

test("the text's numbers", () => {
  const first = serve(PARTS.map((p) => p.id), false);
  assert.equal(first.computed, first.total);
  const best = ["tools", "rules", "user", "history", "clock", "message"];
  assert.equal(serve(best, false).computed, 4592);
  assert.equal(least(false), 4592);
  assert.equal(serve(best, true).computed, 6752);
  assert.equal(least(true), 6752);
  const clockFirst = ["clock", "tools", "rules", "user", "history", "message"];
  assert.equal(serve(clockFirst, false).computed - 4592, 12160);
});
