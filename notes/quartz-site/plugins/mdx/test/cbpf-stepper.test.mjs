// Checks the classic BPF stepper's interpreter against the Linux kernel: on
// every captured packet, the interpreter accepts exactly when a packet socket
// with the same filter received it (recorded by overview-experiments/capture.py
// on Linux 6.18). Also checks the disassembler against `tcpdump -d` and the
// figure's data against the capture.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/operating-systems/ebpf/overview-experiments");
const model = await load("components/cbpf-stepper/model.ts");
const view = await load("components/cbpf-stepper/render.ts");
const { DATA } = await load("components/cbpf-stepper/data.ts");
const capture = JSON.parse(readFileSync(path.join(exp, "packets.json"), "utf8"));

test("the figure's data is the capture", () => {
  assert.deepEqual(DATA.filter, capture.filter);
  assert.equal(DATA.packets.length, capture.packets.length);
  capture.packets.forEach((p, i) => {
    assert.equal(DATA.packets[i].hex, p.hex);
    assert.equal(DATA.packets[i].kernel, p.kernel_accept);
  });
});

test("the interpreter accepts exactly the packets the kernel's socket received", () => {
  let accepted = 0;
  for (const p of DATA.packets) {
    const steps = model.run(DATA.filter, model.bytesOf(p.hex));
    const ret = steps.at(-1).ret;
    assert.equal(ret > 0, p.kernel, p.label);
    if (ret > 0) { accepted++; assert.equal(ret, 262144); }
  }
  assert.equal(accepted, 3);
});

test("the disassembly matches tcpdump -d", () => {
  const lines = readFileSync(path.join(exp, "udp53.txt"), "utf8").trim().split("\n");
  assert.equal(lines.length, DATA.filter.length);
  DATA.filter.forEach((insn, pc) => {
    const want = lines[pc].replace(/^\(\d+\)\s+/, "").replace(/\s+/g, " ").trim();
    assert.equal(model.disasm(insn, pc).replace(/\s+/g, " ").trim(), want);
  });
});

test("the paths through the program", () => {
  const pcs = (label) => model.run(DATA.filter, model.bytesOf(DATA.packets.find((p) => p.label === label).hex)).map((s) => s.pc);
  assert.deepEqual(pcs("DNS query over UDP to port 53"), [0, 1, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  assert.deepEqual(pcs("DNS query over UDP to port 53 on IPv6"), [0, 1, 2, 3, 4, 5, 14]);
  assert.deepEqual(pcs("UDP to port 53, non-first IPv4 fragment"), [0, 1, 6, 7, 8, 9, 10, 15]);
  assert.deepEqual(pcs("ARP request"), [0, 1, 6, 15]);
  // The IHL 7 packet's port is found through X = 28
  const opt = model.run(DATA.filter, model.bytesOf(DATA.packets.find((p) => p.label.includes("IPv4 option")).hex));
  assert.equal(opt.find((s) => s.pc === 11).x, 28);
  assert.deepEqual(opt.find((s) => s.pc === 12).read, [44, 2]);
});

test("loads past the end of the packet return 0", () => {
  const steps = model.run([[0x28, 0, 0, 100], [0x06, 0, 0, 1]], new Uint8Array(20));
  assert.equal(steps.length, 1);
  assert.equal(steps[0].ret, 0);
  assert.equal(steps[0].outOfBounds, true);
});

test("ALU, scratch memory and register moves follow the cBPF definitions", () => {
  const prog = [[0x00, 0, 0, 7], [0x04, 0, 0, 5], [0x02, 0, 0, 3], [0x07, 0, 0, 0], [0x24, 0, 0, 3], [0x60, 0, 0, 3], [0x0c, 0, 0, 0], [0x16, 0, 0, 0]];
  // A=7; A+=5 -> 12; M[3]=12; X=A=12; A*=3 -> 36; A=M[3]=12; A+=X -> 24; ret A
  const steps = model.run(prog, new Uint8Array(0));
  assert.equal(steps.at(-1).ret, 24);
});

test("render produces disabled controls and every step renders", () => {
  const html = view.render({});
  assert.match(html, /<select name="packet" disabled>/);
  assert.equal((html.match(/<button[^>]* disabled>/g) ?? []).length, 4);
  assert.doesNotMatch(html, /—|NaN|undefined/);
  DATA.packets.forEach((_, packet) => {
    const n = view.stepsOf({ packet, step: 0 }).length;
    for (let step = 0; step <= n; step++) {
      const s = { packet, step };
      const out = view.progHtml(s) + view.regsHtml(s) + view.hexHtml(s) + view.explainHtml(s) + view.verdictHtml(s);
      assert.doesNotMatch(out, /—|NaN|undefined|disagrees/);
    }
  });
});
