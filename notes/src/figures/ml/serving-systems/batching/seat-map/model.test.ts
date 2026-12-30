import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { nameOf, serve, type Rule } from "./model.ts";
import { SEATS, SECONDS, SERVED, chartHtml } from "./render.ts";

const replayed: Record<string, number[]> = JSON.parse(readFileSync(new URL("./replayed.json", import.meta.url), "utf8"));
const RULES: Rule[] = [false, true].flatMap((join) => [false, true].map((leave) => ({ join, leave })));

test("makes the same passes, tokens and seconds as serve.py with the same lines deleted", () => {
  for (const seats of SEATS) {
    for (const rule of RULES) {
      const r = serve(data.answers, seats, rule, data.ms);
      const [passes, tokens, seconds] = replayed[`${seats} ${nameOf(rule)}`];
      assert.equal(r.passes, passes);
      assert.equal(r.tokens, tokens);
      assert.ok(Math.abs(r.seconds - seconds) < 1e-3);
    }
  }
});

test("no seat holds two requests at once, and every bar is as long as its answer", () => {
  for (const seats of SEATS) {
    for (const rule of RULES) {
      const { stays } = serve(data.answers, seats, rule, Array(64).fill(1000), SECONDS * 20);
      const until: number[] = Array(seats).fill(0);
      for (const s of stays) {
        assert.ok(s.from >= until[s.seat]);
        until[s.seat] = s.out;
        if (s.done < Infinity) assert.equal(s.done - s.from, data.answers[s.request]);
        assert.ok(s.out >= s.done);
      }
    }
  }
});

test("two seats, answers of 4, 8 and 4 tokens", () => {
  const ends = (rule: Rule) => serve([4, 8, 4, 1, 1], 2, rule, [1000, 1000], 12).stays.slice(0, 3).map((s) => s.done);
  assert.deepEqual(ends({ join: false, leave: false }), [4, 8, 12]);
  assert.deepEqual(ends({ join: true, leave: false }), [4, 8, 12]);
  assert.deepEqual(ends({ join: false, leave: true }), [4, 8, 12]);
  assert.deepEqual(serve([4, 8, 4, 1, 1, 9, 9], 2, { join: true, leave: true }, [1000, 1000], 9).stays.slice(0, 3).map((s) => s.done), [4, 8, 8]);
});

test("the picture has requests for all of its two minutes", () => {
  for (const seats of SEATS) for (const rule of RULES) assert.ok(serve(data.answers, seats, rule, data.ms, SERVED).seconds >= SERVED);
  assert.match(chartHtml({ join: true, leave: true }, 64), /100%/);
});

test("every batch in the picture that waits has its longest answer marked, the one that runs over the edge too", () => {
  for (const seats of SEATS) {
    const { stays } = serve(data.answers, seats, { join: false, leave: false }, data.ms, SERVED);
    const drawn = stays.filter((s) => s.from < SECONDS);
    for (let i = 0; i < drawn.length; i += seats) assert.ok(drawn.slice(i, i + seats).some((s) => s.last), `${seats} seats, request ${i}`);
  }
});

test("joining alone changes nothing, and the figure says so", () => {
  const paths = (html: string) => html.match(/ d="[^"]*"/g);
  const join = chartHtml({ join: true, leave: false }, 64);
  assert.deepEqual(paths(join), paths(chartHtml({ join: false, leave: false }, 64)));
  assert.match(join, /No change/);
});

test("whoever comes just after the second batch has started waits 48 seconds, as the text says", () => {
  const { stays } = serve(data.answers, 64, { join: false, leave: false }, data.ms, SERVED);
  assert.equal(Math.round(stays[128].from - stays[64].from), 48);
});
