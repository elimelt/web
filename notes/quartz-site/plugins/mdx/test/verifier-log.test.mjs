// Checks the verifier-log figure's replay against the verifier's own output:
// the embedded logs against the files in ebpf/verifier-experiments/verifier-logs, the
// parsed instructions against the log's "Live regs before insn" listing, the
// reconstructed state against every state line the verifier printed, and the
// verdicts and statistics against the closing lines.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const logsDir = path.join(here, "../../../../content/systems/operating-systems/ebpf/verifier-experiments/verifier-logs");
const model = await load("components/verifier-log/model.ts");
const view = await load("components/verifier-log/render.ts");
const data = await load("components/verifier-log/data.ts");
const replays = Object.fromEntries(data.PROGRAMS.map((p) => [p, model.replay(p, data.LOGS[p])]));

test("the embedded logs are the files in verifier-experiments/verifier-logs", () => {
  for (const p of data.PROGRAMS) assert.equal(data.LOGS[p], readFileSync(path.join(logsDir, `${p}.txt`), "utf8"), p);
});

test("every processed instruction matches the log's listing of that instruction", () => {
  for (const [p, r] of Object.entries(replays)) {
    assert.ok(r.insns.length >= 10, p);
    for (const s of r.steps) {
      const i = r.insns.find((x) => x.pc === s.pc);
      assert.ok(i, `${p}: pc ${s.pc} not in listing`);
      assert.equal(s.op, i.op, `${p} ${s.pc}`);
      assert.equal(s.text, i.text, `${p} ${s.pc}`);
    }
  }
});

test("a full state after a path switch equals the model's state, and agrees with the state at the jump", () => {
  let n = 0, m = 0;
  for (const [p, r] of Object.entries(replays)) {
    for (const c of r.checks) {
      if (c.kind === "from") {
        assert.deepEqual(c.model, c.printed, `${p} from-line at ${c.pc}`);
        assert.ok(c.atBranch, `${p}: the jump before ${c.pc} was processed`);
        // The queued state is the state at the jump, refined only in the jump's operands.
        for (const [reg, v] of Object.entries(c.printed)) {
          if (c.branchOperands.includes(reg)) continue;
          assert.equal(c.atBranch[reg], v, `${p} ${reg} at the jump to ${c.pc}`);
          m++;
        }
        n++;
      }
      if (c.kind === "after-from") {
        for (const [reg, v] of Object.entries(c.printed)) assert.equal(c.model[reg], v, `${p} ${reg} at ${c.pc}`);
      }
    }
  }
  assert.equal(n, 3); // bounds_ok's three queued branches
  assert.ok(m >= 9);
});

test("each printed delta agrees with the model's prior state except where the instruction may change it", () => {
  let n = 0;
  for (const [p, r] of Object.entries(replays)) {
    for (const c of r.checks.filter((x) => x.kind === "delta")) {
      for (const [reg, v] of Object.entries(c.printed)) {
        if (c.exempt.includes(reg) || !(reg in c.model)) continue;
        assert.equal(c.model[reg], v, `${p}: ${reg} before ${c.pc}`);
        n++;
      }
    }
  }
  assert.ok(n >= 15, `${n} comparisons`);
  // index_masked prints insn 5's delta on its own line after precision backtracking.
  const late = replays.index_masked.checks.find((c) => c.kind === "delta" && c.pc === 6 && c.exempt.includes("R2"));
  assert.ok(late);
  assert.equal(late.model.R1, late.printed.R1);
});

test("unprinted effects: the call clears R1 to R5, and a packet check extends same-id pointers", () => {
  const call = replays.null_checked.steps.find((s) => s.text.startsWith("call"));
  assert.deepEqual(call.clobbered, ["R1", "R2"]);
  assert.ok(!("R1" in call.after) && !("R2" in call.after));
  const ok = replays.bounds_ok.steps;
  assert.deepEqual(ok.find((s) => s.pc === 5).propagated, ["R2"]);
  const s7 = ok.find((s) => s.pc === 7 && !s.branch);
  assert.deepEqual(s7.propagated, ["R1"]);
  assert.equal(s7.after.R1, "pkt(off=14,r=34)");
  // The load at insn 8 through R1 (offset 14 + 9, one byte) fits the propagated range 34.
  assert.ok(14 + 9 + 1 <= 34);
});

test("verdicts, error messages and processed counts match the logs", () => {
  const want = { bounds_ok: [true, 16, 1], bounds_missing: [false, 6, 0], null_unchecked: [false, 7, 0], null_checked: [true, 13, 1], index_masked: [true, 10, 0] };
  for (const [p, [acc, proc, states]] of Object.entries(want)) {
    const r = replays[p];
    assert.equal(r.accepted, acc, p);
    assert.equal(r.processed, proc, p);
    assert.equal(r.totalStates, states, p);
    // Every processed instruction, a pruned one included, is one step.
    assert.equal(r.steps.length, proc, p);
  }
  const bm = replays.bounds_missing.steps.at(-1);
  assert.equal(bm.pc, 5);
  assert.deepEqual(bm.error, ["invalid access to packet, off=23 size=1, R2(id=0,off=23,r=14)", "R2 offset is outside of the packet"]);
  const nu = replays.null_unchecked.steps.at(-1);
  assert.equal(nu.pc, 7);
  assert.deepEqual(nu.error, ["R0 invalid mem access 'map_value_or_null'"]);
  const pruned = replays.null_checked.steps.at(-1);
  assert.ok(pruned.pruned);
  assert.deepEqual(pruned.branch, { from: 7, to: 11 });
  assert.deepEqual(model.liveRegs(replays.null_checked.insns.find((i) => i.pc === 11).live), []);
  const prec = replays.index_masked.steps.find((s) => s.pc === 5).precise;
  assert.deepEqual(prec, { regs: "r1", through: [3, 2, 1, 0] });
});

test("tnum decoding agrees with the printed bounds", () => {
  const t = model.parseTnum("(0x0; 0x78)");
  const b = model.tnumBits(t);
  assert.deepEqual(b.unknown, [3, 4, 5, 6]);
  assert.deepEqual(b.ones, []);
  assert.equal(b.min, 0n);
  assert.equal(b.max, 120n);
  const r1 = model.parseValue(replays.index_masked.steps.find((s) => s.pc === 2).after.R1);
  assert.equal(BigInt(r1.attrs.umax), b.max);
  assert.equal(r1.attrs.smin, "0");
  assert.match(model.describeTnum(t), /bits 3 to 6 unknown.*multiple of 8/);
  // For every scalar the log prints with var_off, the tnum's largest value bounds umax from above.
  for (const r of Object.values(replays)) {
    for (const s of r.steps) {
      for (const v of Object.values(s.after)) {
        const pv = model.parseValue(v);
        if (!pv.attrs.var_off || !pv.attrs.umax) continue;
        assert.ok(model.tnumBits(model.parseTnum(pv.attrs.var_off)).max >= BigInt(pv.attrs.umax), v);
      }
    }
  }
});

test("every value in every step has a reading", () => {
  for (const r of Object.values(replays)) {
    for (const s of r.steps) for (const [reg, v] of Object.entries(s.after)) {
      const e = model.explain(reg, v);
      assert.ok(e.length > 20 && e !== v, `${reg}=${v}`);
      assert.ok(!e.includes("—"));
    }
  }
});

test("render returns disabled controls and the first step; every step renders", () => {
  const html = view.render({ program: "null_checked" });
  assert.match(html, /<figure class="vlg" data-state=/);
  assert.match(html, /<input type="range" name="step" min="0" max="12"[^>]* disabled>/);
  assert.match(html, /name="prev" disabled/);
  assert.match(html, /data-program="null_checked" aria-pressed="true" disabled/);
  assert.ok(!html.includes("—"));
  assert.match(view.render({ program: "nope" }), /data-program="bounds_ok" aria-pressed="true"/);
  for (const p of data.PROGRAMS) {
    const n = replays[p].steps.length;
    for (let k = 0; k < n; k++) {
      const b = view.bodyHtml({ program: p, step: k });
      assert.match(b, /vlg-cur/);
      assert.ok(!b.includes("—"));
    }
    const last = view.bodyHtml({ program: p, step: n - 1 });
    assert.match(last, replays[p].accepted ? /Accepted/ : /Rejected/);
  }
});
