// Checks the syscall-paths figure against the raw results beside the note:
// data.ts must hold exactly the repetitions recorded in syscalls.jsonl and
// variants.jsonl (regrouped here independently of gen_data.py), the medians the
// figure prints must match a separate median computation, every lane a preset
// shows must have a path for every operation it offers, and the rendered figure
// must be complete with its controls disabled.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/kubernetes/vms-and-sandboxes-experiments");
const rows = (f) =>
  readFileSync(path.join(exp, f), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const model = await load("components/syscall-paths/model.ts");
const view = await load("components/syscall-paths/render.ts");
const { MEASURED } = await load("components/syscall-paths/data.ts");

// lane -> op -> run -> [ns]
function regroup(recs, laneOf, opOf) {
  const out = {};
  for (const r of recs) {
    const lane = laneOf(r), op = opOf(r);
    if (!lane || !op) continue;
    ((out[lane] ??= {})[op] ??= {})[r.run] ??= [];
    out[lane][op][r.run].push(r.ns);
  }
  return out;
}

const OPS = new Set(model.OPS.map((o) => o.id));
const pods = regroup(
  rows("syscalls.jsonl"),
  (r) => r.runtime,
  (r) => (OPS.has(r.op) ? r.op : null),
);
const variants = regroup(
  rows("variants.jsonl"),
  (r) => r.runtime,
  (r) => {
    if (r.runtime === "sigsys") return r.op === "sigsys_emulated" ? "getpid" : null;
    if (r.op === "write4k_fsync_rootfs" && r.runtime !== "runc" && r.runtime !== "gvisor") return null;
    return OPS.has(r.op) ? r.op : null;
  },
);
const expected = { ...pods, ...variants };

test("data.ts holds exactly the recorded repetitions, grouped by run", () => {
  assert.deepEqual(Object.keys(MEASURED).sort(), Object.keys(expected).sort());
  for (const lane of Object.keys(expected)) {
    assert.deepEqual(Object.keys(MEASURED[lane]).sort(), Object.keys(expected[lane]).sort(), lane);
    for (const op of Object.keys(expected[lane])) {
      const runs = Object.keys(expected[lane][op]).sort((a, b) => a - b).map((k) => expected[lane][op][k]);
      assert.equal(runs.length, 3, `${lane} ${op}: three runs`);
      assert.equal(MEASURED[lane][op].length, 3, `${lane} ${op}`);
      runs.forEach((r, k) => {
        assert.equal(r.length, 5, `${lane} ${op}: five repetitions per run`);
        // gen_data.py rounds to 0.1 ns
        r.forEach((ns, i) => assert.ok(Math.abs(MEASURED[lane][op][k][i] - ns) <= 0.051, `${lane} ${op} run ${k} rep ${i}`));
      });
    }
  }
});

const med = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

test("stats() is the median of per-run medians and their range", () => {
  for (const lane of Object.keys(model.LANES)) {
    const key = model.LANES[lane].data;
    for (const op of model.OPS) {
      const s = model.stats(lane, op.id);
      const runs = key && MEASURED[key]?.[op.id];
      if (!runs) {
        assert.equal(s, null, `${lane} ${op.id}`);
        continue;
      }
      const meds = runs.map(med);
      assert.equal(s.median, med(meds));
      assert.equal(s.min, Math.min(...meds));
      assert.equal(s.max, Math.max(...meds));
      assert.equal(s.reps.length, 15);
    }
  }
});

test("orderings the note states hold in the data", () => {
  const m = (lane, op) => model.stats(lane, op).median;
  // a trap costs more than a plain call, systrap more than the bare trap, ptrace far more
  assert.ok(m("host", "getpid") < m("sigsys", "getpid"));
  assert.ok(m("sigsys", "getpid") < m("systrap", "getpid"));
  assert.ok(10 * m("systrap", "getpid") < m("ptrace", "getpid"));
  // the vDSO never traps: within 2x of native under gVisor
  assert.ok(m("gvisor", "clock_gettime") < 2 * m("runc", "clock_gettime"));
  // gVisor's rootfs fsync does not reach the disk; its volume fsync does
  assert.ok(m("gvisor", "write4k_fsync_rootfs") < m("runc", "write4k_fsync_rootfs") / 5);
  assert.ok(m("gvisor", "write4k_fsync_volume") > m("runc", "write4k_fsync_volume"));
  // directfs avoids the gofer round trip for metadata operations
  assert.ok(5 * m("systrap", "creat_close_unlink_volume") < m("systrap-nodirectfs", "creat_close_unlink_volume"));
});

test("every lane of every preset has a path for every offered operation", () => {
  for (const [key, p] of Object.entries(model.PRESETS)) {
    const offered = model.OPS.filter((o) => p.lanes.some((l) => model.stats(l, o.id)));
    assert.ok(offered.some((o) => o.id === p.op), `${key} opens on an offered operation`);
    for (const o of offered) {
      for (const l of p.lanes) {
        const hops = model.path(l, o.id);
        if (l === "sigsys" && o.id !== "getpid") assert.equal(hops.length, 0);
        else assert.ok(hops.length >= 2, `${key} ${l} ${o.id}`);
      }
    }
  }
});

test("the log axis is monotonic and clamped", () => {
  let prev = -1;
  for (let e = 0; e <= 7; e += 0.25) {
    const f = model.axisFraction(10 ** e);
    assert.ok(f >= prev && f >= 0 && f <= 1);
    prev = f;
  }
  assert.equal(model.axisFraction(1), 0);
  assert.equal(model.axisFraction(1e9), 1);
});

test("render produces a complete, disabled figure for every preset and operation", () => {
  for (const preset of Object.keys(model.PRESETS)) {
    const html = view.render({ preset });
    assert.match(html, /<figure class="sp"/);
    assert.match(html, /disabled/);
    assert.ok(!/NaN|undefined|Infinity/.test(html), preset);
    assert.equal((html.match(/class="sp-lane /g) || []).length, model.PRESETS[preset].lanes.length);
    for (const o of model.OPS) {
      const st = { preset, op: o.id };
      const lanes = view.lanesHtml(st) + view.readoutHtml(st);
      assert.ok(!/NaN|undefined|Infinity/.test(lanes), `${preset} ${o.id}`);
    }
  }
  assert.ok(view.render({ preset: "nope" }).includes("runc"));
});
