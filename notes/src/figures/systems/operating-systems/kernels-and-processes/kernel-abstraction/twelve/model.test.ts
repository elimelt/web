import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CASES, LINUX, level, recorded, result, verdict, type Level, type Setup } from "./model.ts";
import { render } from "./render.ts";

const dir = new URL("../../../../../../../content/systems/operating-systems/kernels-and-processes/kernel-abstraction-experiments/", import.meta.url);
const tsv = readFileSync(new URL("twelve.tsv", dir), "utf8");
const rings = readFileSync(new URL("rings/rings.tsv", dir), "utf8").trimEnd().split("\n").slice(1).map((l) => l.split("\t"));

test("an ordinary Linux program saw what the rule says", () => {
  const saw = recorded(tsv);
  for (const c of CASES) {
    const s = saw.get(c.id)!;
    const v = verdict(c, LINUX);
    const flag = /asked for (\d), is (\d)/.exec(s);
    const got = /^vector (13|14)/.test(s) ? "refused" : flag && flag[1] !== flag[2] ? "ignored" : "runs";
    assert.equal(got, v, c.id);
  }
});

test("the small kernel tried every case under all 32 settings", () => {
  assert.equal(rings.length, 384);
  assert.equal(new Set(rings.map((r) => r.slice(0, 6).join())).size, 384);
});

test("the rule gives the recorded outcome, vector, error code and flags in all 384", () => {
  for (const [mode, iopl, gate3, gate14, page, id, vector, error, IF, IOPL, end, answer] of rings) {
    const s = { mode: +mode, iopl: +iopl, gate3: +gate3, gate14: +gate14, page: +page } as Setup;
    const c = CASES.find((x) => x.id === id)!;
    const v = verdict(c, s);
    const at = `${id} ${JSON.stringify(s)}`;
    // Exception 0x80 is how a case that went on reports back.
    const expected = v === "refused"
      ? id === "load_kernel" ? ["e", "5"] : ["d", { int3: "1a", int14: "72", iretq_0: "8" }[id] ?? "0"]
      : [{ int3: "3", int14: "e" }[id] ?? "80", "-"];
    assert.deepEqual([vector, error], expected, at);
    assert.equal(IF, (id === "cli" || id === "popf_if") && v === "runs" ? "0" : "1", at);
    assert.equal(IOPL, id === "popf_iopl" && v === "runs" ? "3" : iopl, at);
    assert.equal(end, id === "iretq_3" ? "3" : mode, at);
    if (id === "read_cs") assert.equal(parseInt(answer, 16) & 3, s.mode, at);
  }
});

test("in kernel mode nothing is refused or ignored, whatever the numbers", () => {
  const both: Level[] = [0, 3];
  for (const iopl of both) for (const gate3 of both) for (const gate14 of both) for (const page of both)
    for (const c of CASES) assert.equal(verdict(c, { mode: 0, iopl, gate3, gate14, page }), "runs");
});

test("cpuid and reading cs are compared with nothing", () => {
  assert.deepEqual(CASES.filter((c) => level(c, LINUX) === null).map((c) => c.id), ["read_cs", "cpuid"]);
});

test("the sentences carry the recorded values", () => {
  const saw = recorded(tsv);
  assert.match(result("int14", saw.get("int14")!), /13.*0x72/);
  assert.match(result("iretq_0", saw.get("iretq_0")!), /13.*0x10/);
  assert.match(result("load_kernel", saw.get("load_kernel")!), /14.*0x5/);
  assert.match(result("read_cs", saw.get("read_cs")!), /0x33/);
  assert.match(result("popf_if", saw.get("popf_if")!), /was 1.*a 0.*still 1/);
  assert.match(result("popf_iopl", saw.get("popf_iopl")!), /was 0.*a 3.*still 0/);
  assert.match(result("hlt", saw.get("hlt")!), /error code `0`/);
});

test("the built sheet shows every answer", () => {
  const html = render(tsv);
  assert.equal(html.match(/tw-truth/g)!.length, 12);
  assert.equal(html.match(/class="tw-refused tw-truth"/g)!.length, 6);
  assert.equal(html.match(/class="tw-ignored tw-truth"/g)!.length, 2);
});
