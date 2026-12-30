import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { START, answers, waits } from "./model.ts";
import { show } from "./render.ts";

const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const lab = new URL("../../../../../../../content/systems/scheduling/0-foundations/queueing-theory-experiments/", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("pool_reference.json", lab), "utf8"));

test("many servers agree with the reference, the 99th percentile of the wait too", () => {
  for (const key of Object.keys(reference.erlang_c)) {
    const [c, load] = key.split("/").map(Number);
    close(waits(c * load, c), reference.erlang_c[key]);
    const out = answers({ ...START, rate: c * load, size: 1000, servers: c });
    close(out.mmc / 1000, reference.mmc_mean[key] - 1, 1e-9);
    // By definition of the percentile, one job in a hundred waits longer.
    if (out.tail) close(out.erlang * Math.exp(-c * (1 - load) * (out.tail / 1000)), 0.01);
    else assert.ok(out.erlang <= 0.01 + 1e-12);
  }
});

test("the numbers the text gives", () => {
  const one = answers(START);
  close(one.mm1, 100);
  close(one.present, 9);
  close(one.p99, 460.517, 1e-4);
  close(one.md1, 45);
  assert.equal(show("mmc", { ...START, servers: 2 }), "2.54 ms");
  close(answers({ ...START, cv2: 4.263157894736842 }).mg1 + 10, 246.84, 1e-3);
});

test("one server in the many-server rows is the one-server row", () => {
  const { mm1, mmc } = answers(START);
  close(mmc, mm1 - START.size);
});

test("overload, idleness and a thousand servers", () => {
  assert.equal(show("mm1", { ...START, rate: 100 }), "no limit");
  assert.equal(show("mmc", { ...START, rate: 0 }), "0 ms");
  const big = answers({ ...START, rate: 95000, servers: 1000 });
  assert.ok(big.erlang > 0 && big.erlang < 1);
});
