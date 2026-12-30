import assert from "node:assert/strict";
import { test } from "node:test";
import * as s from "./schematic.ts";
import { cx, degrees, si, size, solve, solveAc, type Part } from "./schematic.ts";

const near = (got: number, want: number, tol = 1e-9): void => assert.ok(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${got} is not ${want}`);
const R = (id: string, a: string, b: string, value: number): Part => ({ id, kind: "R", a, b, value });
const V = (id: string, a: string, b: string, value: number): Part => ({ id, kind: "V", a, b, value });

test("lecture 4: a loaded divider, by hand", () => {
  const parts = [V("s", "a", "0", 120), R("1", "a", "b", 1), R("2", "b", "0", 10)];
  const open = solve(parts);
  near(open.at("b"), 1200 / 11);
  near(open.through("1"), 120 / 11);
  near(open.power("2"), 14400 / 121 * 10);
  near(open.power("s"), -14400 / 11);
  const loaded = solve([...parts, { id: "k", kind: "wire", a: "b", b: "c" }, R("L", "c", "0", 10)]);
  near(loaded.at("b"), 100);
  near(loaded.power("1"), 400);
  near(loaded.through("k"), 10);
});

test("lecture 3: the bridge no series or parallel step can start on", () => {
  const parts = [V("s", "a", "0", 12), R("1", "a", "p", 100), R("2", "p", "0", 300), R("3", "a", "q", 300), R("4", "q", "0", 100), R("5", "p", "q", 150)];
  near(12 / -solve(parts).through("s"), 1200 / 7);
});

test("lecture 5: open voltage, short current, and a current source", () => {
  const box = [V("s", "a", "0", 12), R("1", "a", "b", 4e3), R("2", "b", "0", 12e3)];
  near(solve(box).at("b"), 9);
  near(solve([...box, { id: "short", kind: "wire", a: "b", b: "0" }]).through("short"), 3e-3);
  const norton: Part[] = [{ id: "i", kind: "I", a: "0", b: "b", value: 3e-3 }, R("n", "b", "0", 3e3), R("L", "b", "0", 6e3)];
  near(solve(norton).at("b"), 6);
  near(solve(norton).power("i") + solve(norton).power("n") + solve(norton).power("L"), 0);
});

test("lecture 6: RC at 1 kHz against 1/(1 + jwRC), and an RLC at resonance", () => {
  const w = 2 * Math.PI * 1000;
  const a = solveAc([V("s", "a", "0", 1), R("r", "a", "b", 2200), { id: "c", kind: "C", a: "b", b: "0", value: 1e-7 }], w);
  const x = w * 2200 * 1e-7;
  near(size(a.at("b")), 1 / Math.hypot(1, x));
  near(degrees(a.at("b")), (-Math.atan(x) * 180) / Math.PI);
  near(a.power("c"), 0);
  near(a.power("r") + a.power("s"), 0);
  const w0 = 1 / Math.sqrt(1e-3 * 1e-6);
  const r = solveAc([V("s", "a", "0", 1), R("r", "a", "b", 5), { id: "l", kind: "L", a: "b", b: "c", value: 1e-3 }, { id: "c", kind: "C", a: "c", b: "0", value: 1e-6 }], w0);
  near(size(r.through("r")), 0.2);
  near(size(r.at("c")), 1 / (5 * w0 * 1e-6));
});

test("a phasor source may have an angle", () => {
  const a = solveAc([{ id: "s", kind: "V", a: "a", b: "0", value: cx(0, 2) }, R("r", "a", "0", 4)], 100);
  near(a.through("r").im, 0.5);
  near(a.power("r"), 0.5);
});

test("DC: a capacitor is open, an inductor is a wire", () => {
  const a = solve([V("s", "a", "0", 9), R("r", "a", "b", 100), { id: "l", kind: "L", a: "b", b: "c", value: 1 }, R("q", "c", "0", 200), { id: "c", kind: "C", a: "c", b: "0", value: 1 }]);
  near(a.at("c"), 6);
  near(a.through("l"), 0.03);
  near(a.through("c"), 0);
});

test("random ladders agree with series and parallel sums", () => {
  let seed = 7;
  const rnd = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let k = 0; k < 50; k++) {
    const parts: Part[] = [V("s", "0n", "0", 10)];
    const vals = Array.from({ length: 5 }, () => [10 ** (rnd() * 4), 10 ** (rnd() * 4)]);
    vals.forEach(([series, shunt], i) => parts.push(R(`a${i}`, `${i}n`, `${i + 1}n`, series), R(`b${i}`, `${i + 1}n`, "0", shunt)));
    let eq = Infinity;
    for (const [series, shunt] of vals.reverse()) eq = series + 1 / (1 / shunt + 1 / eq);
    const a = solve(parts);
    near(-a.through("s"), 10 / eq, 1e-8);
    near(parts.reduce((sum, p) => sum + a.power(p.id), 0), 0, 1e-8);
  }
});

test("a loose end reads nothing, and impossible circuits say so", () => {
  const cells = solve([V("1", "a", "m", 3.8), V("2", "b", "m", 3.8), R("r", "a", "b", 100)], "b");
  near(cells.through("r"), 0);
  const apart = solve([V("1", "a", "0", 5), R("r", "a", "0", 1), V("2", "x", "y", 9), R("q", "x", "y", 1)]);
  assert.ok(Number.isNaN(apart.at("x")));
  near(apart.between("x", "y"), 9);
  near(apart.through("q"), 9);
  assert.throws(() => solve([V("1", "a", "0", 5), V("2", "a", "0", 6)]), /no single answer/);
  assert.throws(() => solve([{ id: "i", kind: "I", a: "0", b: "a", value: 1 }]), /no way back/);
});

test("si", () => {
  assert.deepEqual([si(0.00755, "A"), si(120 / 11, "A"), si(1200 / 11, "V", 4), si(100, "V", 4), si(999.7, "Ω"), si(-0.000375, "A"), si(0, "V"), si(2200, "Ω"), si(1e-7, "F"), si(NaN, "V")], ["7.55 mA", "10.9 A", "109.1 V", "100 V", "1 kΩ", "−375 µA", "0 V", "2.2 kΩ", "100 nF", "– V"]);
});

test("every part draws finite numbers, only theme colours, and pins follow a turn", () => {
  const a = [10, 10] as const, b = [10, 90] as const;
  const all = [s.resistor(a, b, { label: "R_1" }), s.capacitor(a, b), s.inductor(a, b), s.battery(a, b), s.source(a, b), s.acSource(a, b), s.currentSource(a, b), s.switchPart(a, b), s.diode(a, b), s.led(a, b), s.box(a, b), s.meterSymbol(a, b, "V"), s.npn(a), s.pnp(a), s.nmos(a), s.pmos(a, { bubble: true }), s.opamp(a), s.ground(a), s.dot(a), s.terminal(a, "A"), s.wire(a, b), s.current(a, b, "1 A"), s.volts(a, b, "1 V"), s.probe(a, { end: "+", to: b }), s.meter(b, "1 V")].join("");
  assert.doesNotMatch(all, /NaN|undefined|#[0-9a-f]{3}/i);
  assert.equal(all.split("<g").length, all.split("</g>").length);
  assert.deepEqual(s.pins("npn", [100, 100], { turn: 90 }).b, [100, 70]);
  assert.deepEqual(s.pins("opamp", [0, 0], { plusOnTop: true }).plus, [-40, -12]);
  assert.throws(() => s.resistor(a, [10, 20]), /needs 38 units/);
  assert.match(s.text([0, 0], "V_{out} = R_2 I", {}), /V<\/tspan>.*out<\/tspan><tspan dy="-3.24"> = <\/tspan><tspan font-style="italic">R/);
});
