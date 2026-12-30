import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EXECUTED, EXITS, RETURNS, STEPS, score } from "./model.ts";
import { verdict } from "./render.ts";

const DIR = new URL("../../../../../../../content/systems/operating-systems/virtualization/cpu-experiments/", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, DIR), "utf8");

test("the steps are the instructions of guest.asm", () => {
  const code = read("guest.asm").split("\n").map((l) => l.replace(/;.*/, "").trim()).filter((l) => l && !/^(bits|org)|:$/.test(l));
  assert.deepEqual(STEPS.map((s) => s.text), code);
});

test("the trace has these exits and no other that an instruction asked for", () => {
  const seen = new Map<number, { exits: number; returns: number }>();
  let at = 0;
  const others: string[] = [];
  for (const line of read("hyp-trace.txt").split("\n")) {
    const exit = /kvm_exit: .* reason (.+?) rip 0x(\w+)/.exec(line);
    if (exit) {
      at = parseInt(exit[2], 16) - 0x1000;
      if (exit[1] === "interrupt" || exit[1] === "PF excp") others.push(exit[1]);
      else {
        const s = seen.get(at) ?? { exits: 0, returns: 0 };
        s.exits++;
        seen.set(at, s);
      }
    }
    if (line.includes("kvm_userspace_exit")) seen.get(at)!.returns++;
  }
  assert.deepEqual(others, ["interrupt", "PF excp"]);
  for (const s of STEPS) {
    const got = seen.get(s.at) ?? { exits: 0, returns: 0 };
    assert.deepEqual(got, { exits: s.depth ? s.runs : 0, returns: s.depth === 2 ? s.runs : 0 }, s.text);
    seen.delete(s.at);
  }
  assert.equal(seen.size, 0);
  assert.deepEqual([EXITS, RETURNS], [5, 4]);
});

test("the run counts follow from running the guest by hand", () => {
  // A tiny interpreter for just these instructions.
  const runs = STEPS.map(() => 0);
  const find = (label: string) => STEPS.findIndex((s) => s.label === label);
  let cx = 0;
  let ebx = 0;
  let out = "";
  for (let i = 0; ; i++) {
    const { text } = STEPS[i];
    runs[i]++;
    const mov = /^mov cx, (\d+)/.exec(text);
    if (mov) cx = Number(mov[1]);
    else if (text === "cpuid") ebx = "H".charCodeAt(0) | ("i".charCodeAt(0) << 8) | (10 << 16);
    else if (text === "out dx, al") out += String.fromCharCode(ebx & 255);
    else if (text === "shr ebx, 8") ebx >>>= 8;
    else if (text.startsWith("loop") && --cx) i = find(text.split(" ")[1]) - 1;
    else if (text === "hlt") break;
  }
  assert.deepEqual(runs, STEPS.map((s) => s.runs));
  assert.equal(out, "Hi\n");
  assert.equal(EXECUTED, 2020);
});

test("marks are scored", () => {
  const right = STEPS.map((s) => s.depth > 0);
  assert.equal(score(right).right, 14);
  assert.match(verdict(right), /exactly/);
  const cli = STEPS.map((s) => s.text === "cli");
  assert.deepEqual(score(cli), { marked: 1, right: 10, missed: ["cpuid", "out", "hlt"], extra: ["cli"] });
});
