import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import shown from "./counts.json" with { type: "json" };
import { PUBLISHED, SIZE, SLOTS, TOP, parse, picked, result, slots, type Rule } from "./model.ts";
import { ROOM, START, barsHtml, render, words } from "./render.ts";

const file = (name: string): string => readFileSync(new URL(`../../../../../../../content/systems/security/red-and-blue/which-hole-first-experiments/${name}`, import.meta.url), "utf8");
const [head, ...lines] = file("published.csv").trim().split("\n").map((l) => l.split(","));
const rows = lines.map((l) => Object.fromEntries(l.map((v, i) => [head[i], v])));

test("the figure's counts are the script's", () => {
  assert.deepEqual(shown, JSON.parse(file("counts.json")));
  assert.equal(PUBLISHED, JSON.parse(file("before.json")).published_2026);
  assert.deepEqual(SIZE, { drawn: 1000, exploited: 291 });
});

test("every rule picks what a pass over the raw table picks", () => {
  for (let cut = 0; cut <= TOP; cut += 0.5)
    for (const auto of [false, true])
      for (const total of [false, true]) {
        const r: Rule = { cut, auto, total };
        const fits = rows.filter((x) => (cut === 0 || (x.score !== "" && Number(x.score) >= cut)) && (!auto || x.automatable === "yes") && (!total || x.impact === "total"));
        assert.equal(picked("drawn", r), fits.filter((x) => x.drawn === "1").length);
        assert.equal(picked("exploited", r), fits.filter((x) => x.listed !== "").length);
        assert.ok(!/NaN|undefined|Infinity/.test(Object.values(words(r)).join() + barsHtml("drawn", r) + barsHtml("exploited", r)));
      }
});

test("claims in the text", () => {
  const at = (s: string) => result(parse(s));
  assert.equal(Math.round(at("7").ofHundred), 48);
  assert.equal(at("7").missed, 35);
  assert.equal(Math.round(at("9").ofHundred), 8);
  assert.equal(at("9").caught, 145);
  assert.equal(at("0 auto total").ofHundred.toFixed(1), "4.4");
  assert.equal(at("0 auto total").caught, 131);
  assert.equal(Math.round(at("0 auto total").oneIn), 43);
  assert.equal(at("9 auto total").ofHundred.toFixed(1), "3.8");
  assert.equal(at("9 auto total").caught, 123);
});

test("no bar outgrows its half, and both halves have one scale", () => {
  for (const g of ["drawn", "exploited"] as const) {
    assert.equal(slots(g, START).length, SLOTS);
    for (const s of slots(g, START)) assert.ok((s.all / SIZE[g]) * 100 <= ROOM[g]);
  }
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const [up, down] = [...css.matchAll(/^    height: ([\d.]+)rem;$/gm)].map((m) => Number(m[1]));
  assert.ok(Math.abs(up / ROOM.drawn - down / ROOM.exploited) < 1e-3);
  assert.ok(render().includes(barsHtml("drawn", START)));
});
