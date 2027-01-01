import assert from "node:assert/strict";
import { test } from "node:test";
import recorded from "../../../../../../../content/systems/operating-systems/kernels-and-processes/handle-tables-experiments/redirects.json" with { type: "json" };
import { answer, LineError, parse, redirect, run, TERMINAL, text } from "./model.ts";
import { PIECES, verdict } from "./render.ts";

const { kinds, outcomes, runs } = recorded as { kinds: string[]; outcomes: ((string | null)[] | null)[]; runs: number[] };
const lists: string[][] = [[]];
for (let from = 0, n = 0; n < 3; n++) {
  const to = lists.length;
  for (; from < to; from++) for (const k of kinds) lists.push([...lists[from], k]);
}

test("the model leaves the files as dash did, on every recorded line", () => {
  assert.equal(lists.length, runs.length);
  lists.forEach((list, i) => {
    const want = outcomes[runs[i]];
    const line = list.join(" ");
    if (!want) return assert.throws(() => run(line), LineError, line);
    const s = run(line);
    const got = ["log", "err", TERMINAL].map((f) => (s.files.has(f) ? text(s.files.get(f)!) : null));
    assert.deepEqual(got, want, line);
  });
});

test("only one shared description or append on both keeps all three words", () => {
  for (const list of lists) {
    let s;
    try {
      s = run(list.join(" "));
    } catch {
      continue;
    }
    const [, a, b] = s.slots;
    const how = answer(s);
    const both = a?.file === "log" && b?.file === "log" && a.write && b.write;
    assert.equal(how, both && a === b ? "shared" : both && a.append && b.append ? "append" : null, list.join(" "));
  }
});

test("the opening line loses one and half of ERROR", () => {
  const log = run(">log 2>log").files.get("log")!;
  assert.equal(text(log), "ERROtwo\n");
  assert.equal(log.flatMap((b) => b.lost.map((l) => l.char)).join(""), "one\nR\n");
  assert.deepEqual(run(">log 2>log").slots.slice(1, 3).map((d) => d!.at), [8, 6]);
});

test("lines outside the drawing are refused with a reason", () => {
  for (const bad of ["&>log", ">&log", ">", "2>&", "2>&x", "log", "2 >log", "| cat", ">log; ls", "7>log", ">&9", ">/etc/passwd", "2>&3", "<none", ">averylongname"]) assert.throws(() => run(bad), (e: Error) => e instanceof LineError && e.message.length > 20, bad);
  assert.equal(parse("./both > log 2>&1").length, 2);
  assert.equal(parse("  ").length, 0);
});

test("every state has a verdict", () => {
  for (const a of ["", ...PIECES, "2>&-", "<log", "2<log"]) for (const b of ["", ...PIECES]) for (let k = 0; k < 4; k++) assert.ok(verdict(run(`${a} ${b}`, k), k).length > 10);
  assert.ok(redirect([]).slots[0]);
});
