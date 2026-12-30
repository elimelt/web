import { test } from "node:test";
import assert from "node:assert/strict";
import images from "./compiler/images.json" with { type: "json" };
import objdump from "./objdump.json" with { type: "json" };
import results from "../../../../../../content/systems/operating-systems/ebpf/isa-and-jit-experiments/results.json" with { type: "json" };
import { compile } from "../../../../../../content/systems/operating-systems/ebpf/isa-and-jit-experiments/jit.mjs";
import { decode, parse } from "./compiler/bpf.ts";
import { MOST as LINES, START, run } from "./compiler/model.ts";
import { decodeOne, disassemble, hex, unhex } from "./disasm.ts";
import { FEWEST, MOST, REACH, lands, long, short } from "./loop/model.ts";
import { OPS, size, steps } from "./registers/model.ts";
import { ROWS } from "./rewrites/rows.ts";

const R = [...Array(10).keys()];
const kernel = Object.entries(images as Record<string, string[]>);
const PROLOGUE = /^f30f1efa0f1f4400000f1f00554889e5f30f1efa(4883ec..)?(53)?(4155)?(4156)?(4157)?$/;

test("the compiler writes the kernel's bytes, for every recorded program", () => {
  assert.ok(kernel.filter(([name]) => name.startsWith("random")).length >= 100);
  for (const [name, [xlated, jited]] of kernel) {
    const ours = compile(decode(xlated)).code.flat().map(hex).join("");
    assert.ok(jited.endsWith(ours), name);
    assert.match(jited.slice(0, -ours.length), PROLOGUE, name);
  }
});

test("a chain of jumps settles one a pass, and is stopped after 15", () => {
  const short = (name: string) => {
    const { code, pass } = compile(decode(images[name as "chain 14"][0]));
    const jumps = code.filter((c: number[], i: number) => decode(images[name as "chain 14"][0])[i].op === "if");
    return { pass, two: jumps.filter((j: number[]) => j.length === 6).length, filled: jumps.filter((j: number[]) => String(j).includes("15,31,64,0")).length, all: jumps.length };
  };
  assert.deepEqual(short("chain 14"), { pass: 16, two: 14, filled: 0, all: 14 });
  assert.deepEqual(short("chain 20"), { pass: 16, two: 14, filled: 1, all: 20 });
});

test("the compiled DNS filter has the sizes the text gives", () => {
  const program = decode(images.dns[0]);
  const { code, pass } = compile(program);
  const jumps = program.filter((p) => p.op === "if");
  // with 64 bytes to an instruction, a jump over two or more is long at first
  const longAtFirst = jumps.filter((p) => p.off! * 64 > 127).length;
  assert.deepEqual([program.length, jumps.length, longAtFirst, pass], [24, 6, 5, 3]);
  assert.deepEqual([code.flat().length, code.flat().length + 4 * longAtFirst], [103, 123]);
  assert.equal(results["dns on 6.18"].length / 2, 122);
});

test("the disassembler agrees with objdump", () => {
  let n = 0;
  for (const [bytes, text] of Object.entries(objdump as Record<string, string>)) {
    const ours = decodeOne(unhex(bytes));
    assert.equal(ours.bytes.map(([, b]) => hex(b)).join(""), bytes);
    // objdump writes a jump's target, a nop's operand and long constants in its own way
    const plain = text.replace(/^(j\w+|nop)\b.*/, "$1").replace(/,0xffffffff([89a-f][0-9a-f]{7})$/, (_, h) => `,-0x${(-(parseInt(h, 16) | 0)).toString(16)}`).replace(/\+0x0\]/, "+0x0]");
    const mine = ours.text.replace(/^(j\w+|nop)\b.*/, "$1");
    const constant = (t: string) => t.replace(/,(-?0x[0-9a-f]+)$/, (_, h) => `,${Number(h.replace("-", "")) * (h[0] === "-" ? -1 : 1) | 0}`);
    assert.equal(constant(mine), constant(plain), bytes);
    n++;
  }
  assert.ok(n > 300);
});

test("every cell of the grid reads as whole instructions, one of them the operation", () => {
  for (const o of OPS) for (const d of R) for (const s of R) {
    const list = steps(o.id, d, s);
    assert.equal(list.flatMap((x) => x.bytes).length, size(o.id, d, s));
    assert.equal(list.filter((x) => x.part === "op").length, 1, `${o.id} ${d} ${s}`);
  }
});

test("what the text says about the grid", () => {
  const all = (id: string) => R.flatMap((d) => R.map((s) => size(id, d, s)));
  const range = (id: string) => [Math.min(...all(id)), Math.max(...all(id))];
  assert.deepEqual(range("+="), [3, 3]);
  assert.deepEqual(range("*="), [4, 4]);
  assert.deepEqual(range("/="), [16, 28]);
  assert.deepEqual(range("<<="), [5, 5]);
  for (const d of R) for (const s of R) {
    assert.equal(size("w+=", d, s), [5, 7, 8, 9].some((r) => r === d || r === s) ? 3 : 2);
    assert.equal(size("load", d, s), s === 7 ? 4 : 3);
    assert.equal(size("<<= without BMI2", d, s), s === 4 ? 3 : d === 4 ? 12 : 8);
    assert.equal(size("/=", d, 0), size("/=", d, 1) + 3);
    assert.equal(size("/=", d, 3), size("/=", d, 1) + 3);
  }
});

test("the loop's jump, against both kernels", () => {
  for (const [version, jumps] of [["6.18", results["loop jumps on 6.18"]], ["7.4", results["loop jumps on 7.4"]]] as const) {
    for (const [body, end] of Object.entries(jumps)) assert.ok(end.endsWith(long(Number(body)).code.map(hex).join("")), `${version}, ${body}`);
  }
  const differ = [];
  for (let b = FEWEST; b <= MOST; b++) {
    const [l, s] = [long(b), short(b)];
    assert.ok(lands(l) && lands(s));
    assert.equal(s.size, b + 2 <= REACH ? 2 : 6);
    if (l.size !== s.size) differ.push(b);
  }
  assert.deepEqual(differ, [123, 124, 125, 126]);
});

test("the program in the page", () => {
  const bytes = (line: string) => run(line).rows[0].x86.flatMap((x) => x.bytes.map(([, b]) => hex(b))).join(" ");
  assert.equal(bytes("r1 += r2"), "48 01 f7");
  assert.equal(bytes("r6 += r7"), "4c 01 eb");
  assert.equal(bytes("w1 += w2"), "01 f7");
  for (const loose of ["r1+=r2", "R1 += R2", "  r1  +=r2"]) assert.equal(bytes(loose), "48 01 f7", loose);
  assert.equal(bytes("*(u64 *)(r10 -8)=r1"), bytes("*(u64 *)(r10 -8) = r1"));
  assert.equal(bytes("r1=*(u8*)(r7+0)"), "41 0f b6 7d 00");
  assert.equal(bytes("r1 s>>=3"), bytes("r1 s>>= 3"));
  assert.equal(run(START).rows.filter((r) => r.error).length, 0);
  assert.equal(run("").bytes, 0);
  assert.match(run("r1 /= r2").rows[0].error!, /next figure/);
  assert.match(run("r1 <<= r2").rows[0].error!, /next figure/);
  assert.match(run("r11 += r2").rows[0].error!, /r0 to r10/);
  assert.match(run("r10 = 1").rows[0].error!, /frame pointer/);
  assert.match(run("if r1 > 3 goto +9\nexit").rows[0].error!, /leaves/);
  assert.match(run("hello").rows[0].error!, /not an instruction/);
  assert.equal(run("exit\n".repeat(5000)).rows.length, LINES);
  assert.equal(run("// a comment\n\nr1 += r2 # and another").instructions, 1);
  assert.deepEqual(parse("r3 = *(u16 *)(r2 +12)"), { op: "load", size: 2, d: 3, s: 2, off: 12 });
  assert.equal(disassemble(unhex("4801f7"))[0].text, "add rdi,rsi");
});

test("the three rewritten instructions are the recorded ones", () => {
  const [xlated, jited] = results["rewrites on 7.4"];
  const all = (which: "rewritten" | "compiled") => ROWS.map((r) => r[which].map((l) => l.text));
  // machine code: from the load of data_end to the last line, as this page's disassembler reads it
  const text = disassemble(unhex(jited.slice(jited.indexOf("488b5f08")))).map((x) => x.text);
  let at = 0;
  for (const part of all("compiled")) {
    at = text.findIndex((_, i) => i >= at && part.every((l, j) => text[i + j] === l));
    assert.ok(at >= 0, part[0]);
  }
  // BPF: the same, by the opcodes and registers that jit.mjs is given
  const steps = xlated.match(/.{16}/g)!;
  at = 0;
  for (const part of all("rewritten")) {
    const same = (i: number) => part.every((line, j) => {
      // the two that jit.mjs doesn't translate
      if (line === "r1 /= r2") return steps[i + j] === "3f21000000000000";
      if (/^(b4|63|3f|18|00)/.test(steps[i + j] ?? "00")) return false;
      const want = parse(line.replace("pc", "")), got = decode(steps[i + j])[0];
      return Object.entries(want).every(([key, v]) => got[key as "op"] === v);
    });
    at = steps.findIndex((_, i) => i >= at && same(i));
    assert.ok(at >= 0, part[0]);
  }
});
