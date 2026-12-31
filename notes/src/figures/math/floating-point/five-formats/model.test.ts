import assert from "node:assert/strict";
import { test } from "node:test";
import { FORMATS, read, store } from "./model.ts";
import { off, render, rowsHtml, show } from "./render.ts";

const as = (name: string, text: string) => store(read(text)!, FORMATS.find((f) => f.name === name)!);
const SAMPLES = ["0.1", "0.2", "0.3", "1", "-2.5", "3.14159265358979", "1e-8", "65519", "65520", "2049", "2051", "16777217", "1e-45", "1e-40", "3.4e38", "3.5e38", "5e-324", "1e-310", "1.7976931348623157e308", "1e309", "0"];

test("FP64 and FP32 agree with the machine, bit for bit", () => {
  const view = new DataView(new ArrayBuffer(8));
  const random = Array.from({ length: 500 }, (_, i) => `${(Math.sin(i + 1) * 10 ** ((i % 90) - 45)).toPrecision(9)}`);
  for (const t of [...SAMPLES, ...random]) {
    const v = Number(t);
    view.setFloat64(0, v);
    assert.equal(as("FP64", t).bits.join(""), view.getBigUint64(0).toString(2).padStart(64, "0"), t);
    assert.ok(Object.is(Math.abs(as("FP64", t).value), Math.abs(v)), t);
    view.setFloat32(0, v);
    assert.equal(as("FP32", t).bits.join(""), view.getUint32(0).toString(2).padStart(32, "0"), t);
    assert.equal(as("FP32", t).value, Math.fround(v), t);
  }
});

test("the numbers the page gives", () => {
  assert.equal(as("FP16", "65519").value, 65504);
  assert.equal(as("FP16", "65520").value, Infinity);
  assert.equal(as("FP16", "1e-8").value, 0);
  assert.equal(as("FP16", "2049").value, 2048);
  assert.equal(as("FP16", "2051").value, 2052);
  assert.equal(as("FP16", "0.1").value, 0.0999755859375);
  assert.equal(as("BF16", "0.1").value, 0.10009765625);
  assert.equal(as("BF16", "1e-8").error.toFixed(4), "0.0012");
  assert.equal(as("FP8", "0.1").value, 0.1015625);
  assert.equal(as("FP8", "448").kind, "exact");
  assert.equal(as("FP8", "1000").value, 448);
  assert.equal(as("FP8", "0.001").value, 2 ** -9);
  assert.equal(as("FP32", "16777217").value, 16777216);
  assert.equal(Math.abs(as("FP64", "0.1").error / 5.551115123125783e-17 - 1) < 1e-9, true);
});

test("BF16 is the start of FP32, up to rounding", () => {
  for (const t of ["1.5", "-2.5", "0.15625", "1e-8", "1e30"]) assert.equal(as("BF16", t).bits[1], as("FP32", t).bits[1]);
});

test("text that isn't a decimal is refused", () => {
  for (const t of ["", ".", "-", "1e", "0x10", "1,5", "1e9999", "one"]) assert.equal(read(t), null, t);
  assert.ok(read("\u22120.5")!.negative);
  assert.ok(read(".5") && read("5.") && read(" 1E-3 "));
});

test("what a row says", () => {
  assert.equal(show(1.0011717677116394e-8, 5), "1.0012 × 10<sup>\u22128</sup>");
  assert.equal(off(as("FP16", "70000")), "too large");
  assert.equal(off(as("FP16", "1e-9")), "too small");
  assert.equal(off(as("FP32", "0.5")), "exact");
  assert.equal(off(as("BF16", "0.1")), "0.098% off");
  for (const t of SAMPLES) assert.doesNotMatch(rowsHtml(t), /NaN|undefined|Infinity/);
  assert.match(render(), /FP64/);
});
