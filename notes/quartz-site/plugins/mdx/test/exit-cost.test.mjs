// Checks the exit-cost figure against the recorded data. exit-cost.fixture.json
// holds every line of exitbench.jsonl and pingpong.jsonl verbatim (measured in
// a Firecracker/KVM guest); the medians here are computed from those raw lines
// with a separate implementation and compared with the model's. The CPU share
// is checked against its closed form, rate x cost / 1e9 capped at 1.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/exit-cost/model.ts");
const r = await load("components/exit-cost/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const raw = JSON.parse(readFileSync(path.join(here, "exit-cost.fixture.json"), "utf8"));

// Independent median: sort a copy and take the middle (or the mean of the two middles).
function refMedian(xs) {
  const s = xs.slice().sort((a, b) => a - b);
  const n = s.length;
  return n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

const groupBy = (rows, keyOf, valueOf) => {
  const out = {};
  for (const row of rows) (out[keyOf(row)] ??= []).push(valueOf(row));
  return out;
};
const bench = groupBy(raw.exitbench, (x) => x.op, (x) => x.ns);
const ping = groupBy(raw.pingpong, (x) => `${x.mode}_${x.a}_${x.b}`, (x) => x.rt_ns);

test("the fixture is the full recording: 15 runs per exitbench op, 7 per ping-pong mode", () => {
  assert.equal(Object.keys(bench).length, 12);
  for (const xs of Object.values(bench)) assert.equal(xs.length, 15);
  assert.deepEqual(Object.keys(ping).sort(), ["block_0_0", "block_0_1", "spin_0_1"]);
  for (const xs of Object.values(ping)) assert.equal(xs.length, 7);
});

test("every row's runs and median match the raw recording", () => {
  const expectedKeys = [...Object.keys(bench).filter((k) => k !== "call"), ...Object.keys(ping)].sort();
  assert.deepEqual(m.ROWS.map((row) => row.key).sort(), expectedKeys);
  for (const row of m.ROWS) {
    const src = bench[row.key] ?? ping[row.key];
    assert.deepEqual(row.runs, src, `${row.key} runs`);
    assert.equal(row.median, refMedian(src), `${row.key} median`);
    assert.equal(row.min, Math.min(...src));
    assert.equal(row.max, Math.max(...src));
  }
  // Spot values read off the recording by hand.
  assert.equal(m.rowByKey("cpuid_0").median, 5660.735);
  assert.equal(m.rowByKey("block_0_1").median, 19472.1);
  assert.equal(m.EXIT_COST_NS, refMedian(bench.cpuid_0));
});

test("the model's median handles even lengths and leaves its input alone", () => {
  const xs = [4, 1, 3, 2];
  assert.equal(m.median(xs), 2.5);
  assert.deepEqual(xs, [4, 1, 3, 2]);
  assert.equal(m.median([7]), 7);
  assert.throws(() => m.median([]));
});

test("the call op is absent from the model, the data and the markup", () => {
  assert.ok(bench.call, "the fixture does hold call");
  assert.equal(m.ROWS.some((row) => row.key === "call"), false);
  const html = r.render({});
  assert.ok(!/>call</.test(html));
  assert.ok(!html.includes("0.3 ns"));
});

test("groups: in-guest operations are all far cheaper than every exiting one", () => {
  const guest = m.ROWS.filter((row) => row.group === "guest");
  const exit = m.ROWS.filter((row) => row.group === "exit");
  assert.deepEqual(exit.map((row) => row.key).filter((k) => k.startsWith("cpuid")).length, 4);
  for (const k of ["rdtsc", "rdtscp", "getpid", "int3_sigtrap", "spin_0_1", "block_0_0"]) assert.equal(m.rowByKey(k).group, "guest", k);
  for (const k of ["vmcall", "ud2_sigill", "vmcall_plus_ud2", "block_0_1"]) assert.equal(m.rowByKey(k).group, "exit", k);
  assert.ok(Math.max(...guest.map((row) => row.median)) < Math.min(...exit.map((row) => row.median)));
});

test("CPU share equals rate x median cpuid leaf 0 cost, capped at one vCPU", () => {
  const c = refMedian(bench.cpuid_0);
  for (const rate of [100, 1000, 10_000, 50_000, 176_000, 177_000, 500_000, 1_000_000]) {
    const got = m.exitCost(rate);
    const demand = (rate * c) / 1e9;
    assert.ok(Math.abs(got.demand - demand) < 1e-12, `demand at ${rate}`);
    assert.ok(Math.abs(got.share - Math.min(1, demand)) < 1e-12, `share at ${rate}`);
    assert.ok(got.share <= 1);
  }
  assert.ok(Math.abs(m.exitCost(1).saturationRate - 1e9 / c) < 1e-6);
  assert.equal(m.exitCost(10_000, 5000).share, 0.05);
});

test("cost sentences give the numbers the closed form gives", () => {
  assert.equal(m.costWords(m.exitCost(50_000)), "50,000 exits/s at 5.66 µs each = 28% of the vCPU, leaving 72% for the guest.");
  assert.equal(m.costWords(m.exitCost(10_000)), "10,000 exits/s at 5.66 µs each = 5.7% of the vCPU, leaving 94% for the guest.");
  assert.equal(m.costWords(m.exitCost(100)), "100 exits/s at 5.66 µs each = 0.057% of the vCPU, leaving 100% for the guest.");
  assert.equal(
    m.costWords(m.exitCost(1_000_000)),
    "1,000,000 exits/s at 5.66 µs each would need 566% of the vCPU. It saturates at about 177,000 exits/s, with no time left for the guest.",
  );
});

test("duration labels use three significant figures", () => {
  assert.equal(m.formatNs(14.75), "14.8 ns");
  assert.equal(m.formatNs(191.7), "192 ns");
  assert.equal(m.formatNs(5660.735), "5.66 µs");
  assert.equal(m.formatNs(19472.1), "19.5 µs");
  assert.equal(m.formatNs(999.9), "1.00 µs");
});

test("the slider is log-scaled from 100 to 1,000,000 and round-trips every preset", () => {
  assert.equal(m.rateFromSlider(m.SLIDER_MIN), 100);
  assert.equal(m.rateFromSlider(m.SLIDER_MAX), 1_000_000);
  let last = 0;
  for (let p = m.SLIDER_MIN; p <= m.SLIDER_MAX + 1e-9; p += m.SLIDER_STEP) {
    const rate = m.rateFromSlider(p);
    assert.ok(rate >= last, `monotone at ${p}`);
    assert.ok(Math.abs(rate / 10 ** p - 1) < 0.06, `close to 10^${p}`);
    last = rate;
  }
  for (const [key, { rate }] of Object.entries(m.PRESETS)) {
    // The browser snaps the value attribute to the step grid; the rate must survive that.
    const html = r.render({ preset: key });
    const value = Number(html.match(/name="rate" min="[^"]*" max="[^"]*" step="([^"]*)" value="([^"]*)"/)[2]);
    const snapped = Math.round(value / m.SLIDER_STEP) * m.SLIDER_STEP;
    assert.equal(m.rateFromSlider(snapped), rate, key);
  }
});

test("the dot plot puts every run on the log axis inside the strip", () => {
  assert.equal(m.axisFraction(10), 0);
  assert.equal(m.axisFraction(30_000), 1);
  assert.ok(Math.abs(m.axisFraction(Math.sqrt(10 * 30_000)) - 0.5) < 1e-12);
  for (const row of m.ROWS) for (const ns of row.runs) assert.ok(ns > 10 && ns < 30_000, `${row.key} ${ns} within axis`);
  const html = r.render({});
  const strips = [...html.matchAll(/<svg class="ec-strip"[\s\S]*?<\/svg>/g)].map((x) => x[0]);
  assert.equal(strips.length, m.ROWS.length);
  for (const [i, svg] of strips.entries()) {
    const row = m.ROWS[i];
    const cx = [...svg.matchAll(/cx="([^"]+)"/g)].map((x) => Number(x[1]));
    assert.equal(cx.length, row.runs.length);
    for (const [j, x] of cx.entries()) assert.ok(Math.abs(x - r.xOf(row.runs[j])) < 0.01);
    const tick = Number(svg.match(/class="ec-median" x1="([^"]+)"/)[1]);
    assert.ok(Math.abs(tick - r.xOf(row.median)) < 0.01, `${row.key} median tick`);
  }
});

test("render: disabled slider, preset, caption, median labels, deterministic", () => {
  const a = r.render({});
  assert.equal(a, r.render({}));
  assert.equal(a, r.render({ preset: "nonsense" }));
  assert.match(a, /<input type="range" name="rate"[^>]* disabled>/);
  assert.equal((a.match(/<input /g) ?? []).length, (a.match(/ disabled>/g) ?? []).length);
  assert.match(a, /data-preset="default"/);
  assert.match(a, /<output name="rate">10,000<\/output>/);
  assert.match(a, /data-part="words"[^>]*>10,000 exits\/s at 5.66 µs each = 5.7% of the vCPU/);
  assert.ok(a.includes("Stays in the guest") && a.includes("Exits to the hypervisor"));
  assert.ok(a.includes("may itself be nested"));
  for (const row of m.ROWS) assert.ok(a.includes(`<span class="ec-med">${m.formatNs(row.median)}</span>`), row.key);
  assert.ok(!a.includes("<figcaption>"));
  assert.ok(!/\sid="/.test(a), "no element ids, so two copies can share a page");
  assert.ok(!a.includes("—") && !a.includes("!"), "no em dashes or exclamation marks");

  const h = r.render({ preset: "heavy", caption: "Exits <cost> & time" });
  assert.match(h, /data-preset="heavy"/);
  assert.match(h, /<output name="rate">50,000<\/output>/);
  assert.ok(h.includes("= 28% of the vCPU"));
  assert.match(h, /style="width: 28.3\d*%"/);
  assert.ok(h.includes("<figcaption>Exits &lt;cost&gt; &amp; time</figcaption>"));
});

test("the client redraws the same cost parts the build rendered", () => {
  for (const { rate } of Object.values(m.PRESETS)) {
    const html = r.render({ preset: Object.keys(m.PRESETS).find((k) => m.PRESETS[k].rate === rate) });
    const value = Number(html.match(/name="rate" min="[^"]*" max="[^"]*" step="[^"]*" value="([^"]*)"/)[1]);
    const parts = r.costParts(m.rateFromSlider(value));
    assert.ok(html.includes(`<output name="rate">${parts.rate}</output>`));
    assert.ok(html.includes(`style="width: ${parts.fill}%"`));
    assert.ok(html.includes(`aria-live="polite">${parts.words}</p>`));
  }
});

test("axis labels fit their strip and do not collide at desktop and phone sizes", () => {
  const svg = r.render({}).match(/<svg class="ec-axis"[\s\S]*?<\/svg>/)[0];
  for (const size of [12, 15]) {
    const boxes = texts(svg, { "ec-axis-label": size });
    assert.equal(boxes.length, 4);
    assert.deepEqual(overflow(boxes, viewBox(svg)), []);
    assert.deepEqual(overlaps(boxes, 4), []);
  }
});
