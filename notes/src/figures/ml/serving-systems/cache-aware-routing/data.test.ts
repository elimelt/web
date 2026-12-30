// The figures only draw recorded runs, so these check the record against what
// must hold for any run, against results.json, and against the drawing.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import hour from "./route-hour/data.json" with { type: "json" };
import { RULES, meters, rows, share } from "./route-hour/render.ts";
import price from "./route-price/data.json" with { type: "json" };
import { PRICES, QUEUE, moving, y } from "./route-price/render.ts";
import queues from "./route-queues/data.json" with { type: "json" };
import { SCALE } from "./route-queues/render.ts";

const results = JSON.parse(readFileSync(new URL("../../../../../content/ml/serving-systems/cache-aware-routing-experiments/results.json", import.meta.url), "utf8"));
const measured = results["mooncake-conversation"];
const near = (a: number, b: number, by = 0.01): void => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test("the hour: work, reuse and room add up", () => {
  for (const [name] of RULES) {
    const r = hour.rules[name];
    const read = r.hours.reduce((a, b) => a + b) * 3600 * 5000;
    near(read / measured.tokens, 1 - r.reuse, 0.001);
    assert.ok(r.cache.every((c) => c <= 5000) && r.kept <= r.cache.reduce((a, b) => a + b));
    r.talk.forEach(([server, hit], m) => assert.ok(server >= 0 && server < 8 && hit % 512 === 0 && hit < hour.sizes[m]));
    assert.ok(share(name).found < 1.001);
  }
  near(hour.rules.home2.reuse, measured.rules["home after 2 blocks"].reuse, 0.0001);
  near(hour.rules.turns.reuse, measured.rules["in turn"].reuse, 0.0001);
});

test("a hash of two blocks never moves the conversation, with eight it settles", () => {
  const where = (r: "home2" | "home8" | "home32"): number[] => hour.rules[r].talk.map((x) => x[0]);
  assert.equal(new Set(where("home2")).size, 1);
  assert.equal(new Set(where("home8").slice(0, 5)).size, 4);
  assert.equal(new Set(where("home8").slice(5)).size, 1);
  assert.ok(where("home32").at(-1) !== where("home32").at(-2));
});

test("every rule draws eight rows and all ten messages", () => {
  for (const [name] of RULES) {
    assert.equal(rows(name).match(/rh-row/g)!.length, 8);
    assert.equal(rows(name).match(/title="Message/g)!.length, 10);
    assert.ok(!/NaN|undefined/.test(rows(name) + meters(name)));
  }
});

test("the queues fit their rows and agree with the measured waits", () => {
  for (const [key, name] of [["home", "home after 2 blocks"], ["queue", "shortest queue"]] as const) {
    assert.ok(Math.max(...queues[key].queues.flat()) <= SCALE);
    near(queues[key].mean, measured.rules[name].mean_wait);
  }
});

test("the price plot holds the measured waits, and its ends are the two plain rules", () => {
  for (const [i, load] of price.loads.entries()) {
    const m = measured["load: mean wait"][load === 1 ? "1.0" : String(load)];
    if (!m) continue;
    near(price.home[i], m["home after 2 blocks"]);
    near(price.turns[i], m["in turn"]);
    near(PRICES.find((p) => p.price === 0.3)!.waits[i], m["match - 0.3 queue"]);
    near(QUEUE.waits[i], m["shortest queue"]);
  }
  for (let k = 1; k < PRICES.length; k++) assert.ok(PRICES[k].reuse < PRICES[k - 1].reuse);
  assert.ok(y(1) > y(500) && y(500) > 0);
  assert.ok(!moving(0).includes("NaN"));
});

test("the claims in the text about the longest match, the cut and the price", () => {
  const tools = results["mooncake-toolagent"];
  const seconds = 5000 / ((measured.tokens * (1 - measured.rules["longest match"].reuse)) / 512 / measured.seconds);
  near(1 / (1 - measured.rules["shortest queue"].reuse), 1.12, 0.005);
  assert.ok(seconds > 60 && seconds < 80, "one cache holds a little over a minute");
  assert.ok(measured["seconds since the deepest match was last used (10, 50, 90%)"][1] > 120);
  near(measured["home after n blocks"]["8"].reuse, 0.346, 0.0005);
  near(measured["home after n blocks"]["32"].reuse, 0.2755, 0.0005);
  for (const hour of [measured, tools]) {
    const loads = Object.entries<Record<string, number>>(hour["load: mean wait over ten ways to spread arrivals, by price"]);
    for (const [load, by] of loads) {
      if (hour === measured && Number(load) > 1.2) assert.ok(by["0.1"] < by["0.3"] && by["0.3"] < by["1.0"]);
      else assert.ok(by["0.1"] - Math.min(...Object.values(by)) < 0.2);
    }
    assert.equal(Object.entries<{ mean_wait: number }>(hour.price).sort((a, b) => a[1].mean_wait - b[1].mean_wait)[0][0], "0.3");
  }
});
