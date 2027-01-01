import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Bit, type Inputs, PAGE, simulate, type Sig, trace } from "./circuit.ts";

const logs = new URL("../../../../../content/hardware/digital-design/waveform-diagram-experiments/", import.meta.url);
const log = (name: string) => readFileSync(new URL(name, logs), "utf8").trimEnd().split("\n");

test("the page's run, moment by moment, as Icarus printed it", () => {
  const run = simulate(PAGE, { until: 29 });
  const lines = log("mux.txt").filter((l) => l.includes("SEL="));
  const mine = [...new Set(run.edges.map((e) => e.t))].sort((a, b) => a - b).map((t) => {
    const v = (s: Sig): Bit => run.at(s, t);
    return `${String(t).padStart(2)} SEL=${v("SEL")} I=${v("I")} J=${v("J")} SELN=${v("SELN")} w=${v("w2")}${v("w1")}${v("w0")} VN=${v("VN")} V=${v("V")}`;
  });
  assert.deepEqual(mine, lines);
});

test("730 settings of the delays, with and without the extra gate, as Icarus ran them", () => {
  const lines = log("delays.txt");
  assert.equal(lines.length, 730);
  let fall = 0, rise = 0;
  for (const line of lines) {
    const [digits, f, r, more] = line.split(" ");
    const [SELN, w0, w1, w2, VN, V] = [...digits].map(Number);
    const delays = { SELN, w0, w1, w2, VN, V };
    const when: [number, Inputs][] = [[0, { SEL: 1, I: 1, J: 1 }], [100, { SEL: 0 }], [130, { SEL: 1 }]];
    const low = (extra: boolean, from: number) => {
      const e = simulate(when, { delays, extra, until: 170 }).of("V").filter((x) => x.t >= from && x.t < from + 30);
      return e.length ? `${e[0].t - from}-${e.at(-1)!.t - from}` : "0-0";
    };
    assert.equal(low(false, 100), f, line);
    assert.equal(low(false, 130), r, line);
    assert.equal(more, "0");
    assert.equal(low(true, 100) + low(true, 130), "0-00-0", line);
    if (digits === "141111") continue;
    fall += Number(f !== "0-0");
    rise += Number(r !== "0-0");
    // The rule in the text: the later AND's lead must be at least the slowest gate after it.
    const gap = SELN + w1 - w0, slowest = Math.max(w2, VN, V);
    assert.equal(f !== "0-0", gap >= slowest, line);
    assert.equal(r !== "0-0", -gap >= slowest, line);
  }
  assert.deepEqual([fall, rise], [332, 1]);
});

test("every edge of the page's run has one cause, one gate delay earlier, on a wire its gate reads", () => {
  const reads: Partial<Record<Sig, Sig[]>> = { SELN: ["SEL"], w0: ["I", "SEL"], w1: ["SELN", "J"], w2: ["w0", "w1"], VN: ["w2"], V: ["VN"] };
  const run = simulate(PAGE);
  for (const e of run.edges.filter((e) => e.t >= 10 && e.sig !== "SEL")) {
    assert.equal(e.cause!.t, e.t - 1);
    assert.ok(reads[e.sig]!.includes(e.cause!.sig));
    const others = run.edges.filter((o) => o.t === e.t - 1 && reads[e.sig]!.includes(o.sig));
    assert.equal(others.length, 1);
  }
});

test("both edges of the pulse go back to the same edge of SEL, over 4 gates and over 5", () => {
  const [fall, rise] = simulate(PAGE).of("V").filter((e) => e.t > 10);
  assert.deepEqual(trace(fall).map((e) => `${e.sig}@${e.t}`), ["V@14", "VN@13", "w2@12", "w0@11", "SEL@10"]);
  assert.deepEqual(trace(rise).map((e) => `${e.sig}@${e.t}`), ["V@15", "VN@14", "w2@13", "w1@12", "SELN@11", "SEL@10"]);
  assert.equal(trace(fall).at(-1), trace(rise).at(-1));
});

test("the 56 changes of input, and which of them make V move too often", () => {
  const lines = log("changes.txt").filter((l) => /^[01]{3} /.test(l));
  assert.equal(lines.length, 56);
  const set = (b: string): Inputs => ({ SEL: +b[0], I: +b[1], J: +b[2] }) as Inputs;
  for (const line of lines) {
    const [a, b, moves] = line.split(" ");
    const run = simulate([[0, set(a)], [10, set(b)]], { until: 25 });
    assert.equal(run.of("V").filter((e) => e.t > 10).length, Number(moves), line);
  }
});

test("the extra gate cures the one change of a single input, and four of the other five pulse on", () => {
  const set = (n: number): Inputs => ({ SEL: n >> 2 & 1, I: n >> 1 & 1, J: n & 1 }) as Inputs;
  const pulsing = (extra: boolean) => Array.from({ length: 64 }, (_, i) => [i >> 3, i & 7]).filter(([a, b]) => {
    const run = simulate([[0, set(a)], [10, set(b)]], { extra, until: 25 });
    return run.of("V").filter((e) => e.t > 10).length > Number(run.at("V", 9.5) !== run.at("V", 25));
  }).map((c) => c.map((n) => n.toString(2).padStart(3, "0")).join(" "));
  assert.deepEqual(pulsing(false), ["000 101", "010 101", "110 001", "110 011", "111 001", "111 011"]);
  // Icarus gives the same four for three products at 1 ns a gate.
  assert.deepEqual(pulsing(true), ["000 101", "010 101", "110 001", "111 001"]);
});
