// Checks the VMI figure against a second implementation written here from the
// x86-64 paging rules (Intel SDM Vol. 3A, 4.5, 5-level paging) and the Linux
// list_head layout, run over the recorded fixture (vmi-walk.fixture.json, a
// copy of vexp/fig/vmi-fixture.json). The reference splits addresses as bit
// strings and reads memory a byte at a time, so it shares no code or method
// with the model. It also checks the result against what the guest printed
// about itself at boot: /proc/kallsyms and the first 49 PIDs of its ps.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/vmi-walk/model.ts");
const r = await load("components/vmi-walk/render.ts");
const d = await load("components/vmi-walk/data.ts");
const fx = JSON.parse(readFileSync(new URL("./vmi-walk.fixture.json", import.meta.url)));

// ---------- independent reference ----------
const words = new Map(Object.entries(fx.mem).map(([a, v]) => [BigInt(a), BigInt(v)]));
/** One byte of guest-physical memory, little-endian within its recorded qword. */
function byte(pa) {
  const base = pa - (pa % 8n);
  const w = words.get(base);
  if (w === undefined) throw new Error(`reference: unrecorded ${pa.toString(16)}`);
  return Number((w >> (8n * (pa - base))) & 0xffn);
}
function u64(pa) {
  let v = 0n;
  for (let i = 7n; i >= 0n; i--) v = (v << 8n) | BigInt(byte(pa + i));
  return v;
}
const bits = (va) => va.toString(2).padStart(64, "0"); // bits[0] is bit 63
const field = (va, hi, lo) => parseInt(bits(va).slice(63 - hi, 64 - lo), 2);
/** Physical address bits 51:12 of an entry, as a number of 4 KiB frames times 4096. */
const frameOf = (e) => BigInt(parseInt(bits(e).slice(12, 52), 2)) * 4096n;

/** 5-level walk; returns { pa, trace } with pa null on a not-present entry. */
function refTranslate(va) {
  const cr3 = BigInt(fx.cr3);
  // CR3 bits 51:12 locate the PML5 table; bit 12 is cleared because with PTI
  // Linux sets it to select the user copy of the top table.
  let table = frameOf(cr3) & ~0x1000n;
  const spec = [
    ["PML5", 56, 48],
    ["PML4", 47, 39],
    ["PDPT", 38, 30],
    ["PD", 29, 21],
    ["PT", 20, 12],
  ];
  const trace = [];
  for (const [name, hi, lo] of spec) {
    const index = field(va, hi, lo);
    const e = u64(table + BigInt(index) * 8n);
    trace.push({ name, table, index, entry: e });
    if (bits(e)[63] !== "1") return { pa: null, trace };
    const ps = bits(e)[63 - 7] === "1";
    if (ps && (name === "PDPT" || name === "PD")) {
      const offBits = lo; // 30 for a 1 GiB page, 21 for a 2 MiB page
      const base = (frameOf(e) >> BigInt(offBits)) << BigInt(offBits);
      return { pa: base + (va % (1n << BigInt(offBits))), trace, size: 1n << BigInt(offBits) };
    }
    table = frameOf(e);
  }
  return { pa: table + (va % 4096n), trace, size: 4096n };
}
const vread = (va, n) => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(byte(refTranslate(va + BigInt(i)).pa));
  return out;
};
const vu64 = (va) => vread(va, 8).reduceRight((acc, b) => (acc << 8n) | BigInt(b), 0n);

const linuxBanner = BigInt(fx.sym.linux_banner);
const refBanner = fx.banner_candidates.map(BigInt).filter((pa) => pa % (2n << 20n) === linuxBanner % (2n << 20n));
let refShift = null;
let refTries = 0;
for (let k = 0n; k < 1n << 30n; k += 2n << 20n) {
  refTries++;
  if (refTranslate(linuxBanner + k).pa === refBanner[0]) {
    refShift = k;
    break;
  }
}
const refInit = BigInt(fx.sym.init_task) + refShift;
const refList = [];
{
  const head = refInit + BigInt(fx.off.tasks);
  let task = refInit;
  for (;;) {
    const pid = Number(vu64(task + BigInt(fx.off.pid)) & 0xffffffffn);
    const raw = vread(task + BigInt(fx.off.comm), 16);
    const comm = Buffer.from(raw.slice(0, raw.includes(0) ? raw.indexOf(0) : 16)).toString("latin1");
    refList.push([pid, comm]);
    const next = vu64(task + BigInt(fx.off.tasks));
    if (next === head) break;
    task = next - BigInt(fx.off.tasks);
    assert.ok(refList.length < 1000);
  }
}

// ---------- tests ----------
test("the reference walk reproduces the recorded process list and the KASLR shift", () => {
  assert.equal(fx.expect.length, 62);
  assert.deepEqual(refList, fx.expect);
  assert.equal(refShift, BigInt(fx.kaslr_shift));
  assert.equal(refShift, 0x12400000n);
  assert.equal(refTries, Number(0x12400000n / (2n << 20n)) + 1); // 146 misses, then the hit
});

test("the reference agrees with the guest's own /proc/kallsyms and ps", () => {
  const g = d.GUEST_SAYS;
  assert.equal(BigInt(g.linuxBanner) - linuxBanner, refShift);
  assert.equal(BigInt(g.initTask), refInit);
  const pids = new Set(refList.map(([p]) => p));
  for (let p = g.psFirstPid; p <= g.psLastPid; p++) assert.ok(pids.has(p), `pid ${p}`);
});

test("the figure's data is the fixture", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(d.FIXTURE)), fx);
});

test("the low-21-bit filter keeps exactly one banner copy", () => {
  assert.equal(fx.banner_candidates.length, 4);
  assert.deepEqual(refBanner, [0x87b3520n]);
  const run = m.run();
  assert.equal(run.candidates.filter((c) => c.matches).length, 1);
  assert.equal(run.bannerPa, refBanner[0]);
  for (const c of run.candidates) assert.equal(c.matches, c.pa === refBanner[0]);
});

test("the model reproduces the list, the shift and the try count", () => {
  const run = m.run();
  assert.deepEqual(
    run.hops.map((h) => [h.pid, h.comm]),
    fx.expect,
  );
  assert.equal(run.shift, refShift);
  assert.equal(run.tries, refTries);
  assert.equal(run.tries, 147);
  assert.equal(run.closing, run.head);
  // Every try that missed is accounted for, in order.
  const runs = run.shiftRuns;
  assert.equal(runs[0].first, 1);
  assert.equal(runs.at(-1).kind, "hit");
  assert.equal(runs.at(-1).last, 147);
  for (let i = 1; i < runs.length; i++) assert.equal(runs[i].first, runs[i - 1].last + 1);
  // Each miss really misses, and the reference sees the same outcome.
  for (const s of runs.filter((x) => x.kind !== "hit")) {
    for (let t = s.first; t <= s.last; t++) {
      const pa = refTranslate(linuxBanner + BigInt(t - 1) * (2n << 20n)).pa;
      if (s.kind === "absent") assert.equal(pa, null);
      else assert.ok(pa !== null && pa !== refBanner[0]);
    }
  }
  // Each hop's addresses: task = next - offsetof(tasks), PA from the reference walk.
  for (const [i, h] of run.hops.entries()) {
    if (i === 0) assert.equal(h.task, refInit);
    else assert.equal(h.task, h.next - BigInt(fx.off.tasks));
    assert.equal(h.taskPa, refTranslate(h.task).pa);
  }
});

test("init_task's walk matches the reference level by level", () => {
  const run = m.run();
  const ref = refTranslate(refInit);
  assert.equal(run.initTask, refInit);
  assert.equal(run.init.pa, ref.pa);
  assert.equal(run.init.pageSize, ref.size);
  assert.deepEqual(
    run.init.levels.map((l) => [l.name, l.table, l.index, l.entry]),
    ref.trace.map((t) => [t.name, t.table, t.index, t.entry]),
  );
  // init_task sits in the kernel image, mapped by a 2 MiB page: the walk ends at the PD.
  assert.equal(run.init.levels.length, 4);
  assert.equal(run.init.levels.at(-1).large, true);
  assert.equal(m.tableBase(BigInt(fx.cr3)), 0x2740000n);
});

test("the model reads only recorded memory and fails if a word is missing", () => {
  const run = m.run();
  assert.equal(run.words, Object.keys(fx.mem).length);
  const mem = { ...fx.mem };
  const pidAddr = run.hops[30].taskPa + BigInt(fx.off.pid);
  delete mem["0x" + pidAddr.toString(16)];
  assert.throws(() => m.run({ ...fx, mem }), /no recorded qword/);
});

// A four-level reference walk: the same bit-string method with the PML5 level
// left out. It returns the address of the first entry the recording lacks, or
// null if every entry it needs was recorded.
function refFirstUnrecorded4(va) {
  let table = frameOf(BigInt(fx.cr3)) & ~0x1000n;
  for (const [hi, lo] of [[47, 39], [38, 30], [29, 21], [20, 12]]) {
    const ea = table + BigInt(field(va, hi, lo)) * 8n;
    if (!words.has(ea)) return ea;
    const e = words.get(ea);
    if (bits(e)[63] !== "1") return null;
    if (bits(e)[63 - 7] === "1" && (lo === 30 || lo === 21)) return null;
    table = frameOf(e);
  }
  return null;
}

test("every candidate shift's probe agrees with the reference walk", () => {
  const run = m.run();
  const mem = r.memory();
  for (let a = 1; a <= m.triesOf(run); a++) {
    const va = linuxBanner + BigInt(a - 1) * (2n << 20n);
    const p = m.probe(run, mem, true, a);
    const ref = refTranslate(va);
    assert.equal(p.walk.pa, ref.pa, `try ${a}`);
    assert.equal(p.outcome, ref.pa === null ? "absent" : ref.pa === refBanner[0] ? "hit" : "other", `try ${a}`);
    assert.deepEqual(p.walk.levels.map((l) => [l.name, l.table, l.index, l.entry]), ref.trace.map((t) => [t.name, t.table, t.index, t.entry]));
  }
  // the outcomes the note reports: 135 not present at the PD, 11 elsewhere, then the hit
  const probes = Array.from({ length: 147 }, (_, i) => m.probe(run, mem, true, i + 1));
  assert.equal(probes.filter((p) => p.outcome === "absent" && p.walk.levels.at(-1).name === "PD").length, 135);
  assert.equal(probes.filter((p) => p.outcome === "other").length, 11);
  assert.deepEqual(probes.filter((p) => p.outcome === "hit").map((p) => p.attempt), [147]);
});

test("assuming four levels leaves the recorded reads at the second level, as the reference finds", () => {
  const run = m.run();
  const mem = r.memory();
  for (const a of [1, 100, 136, 147]) {
    const va = linuxBanner + BigInt(a - 1) * (2n << 20n);
    const p = m.probe(run, mem, false, a);
    assert.equal(p.outcome, "unrecorded");
    assert.equal(p.walk.levels.length, 2);
    assert.equal(p.walk.levels.at(-1).entryPa, refFirstUnrecorded4(va));
    // the 4-level walker's "PDPT" is the guest's PML4 table
    const real = m.realLevels(mem, run, va);
    assert.equal(real.get(p.walk.levels[1].table), "PML4");
    assert.equal(real.get(p.walk.levels[0].table), "PML5");
  }
  assert.equal(m.walk(mem, run.cr3, false, run.initTask).stop, "unrecorded");
  // probing does not touch run()'s count of reads
  assert.equal(run.totalReads, 2150);
});

test("render: disabled controls, the found shift, and the process list only for the hit", () => {
  const html = r.render({});
  assert.equal(html, r.render({}));
  assert.match(html, /<input type="range" name="try" min="1" max="147" step="1" value="147"[^>]*disabled>/);
  assert.match(html, /name="la57-1" aria-pressed="true" disabled/);
  assert.match(html, /name="la57-0" aria-pressed="false" disabled/);
  assert.doesNotMatch(html, /\sid="/); // nothing page-global, so two copies coexist
  assert.equal((html.match(/<li class="vw-user">/g) ?? []).length, 3);
  assert.equal((html.match(/<ol class="vw-ps"[^>]*>(.*?)<\/ol>/s)[1].match(/<li/g) ?? []).length, 62);
  assert.match(html, /0x12400000/);
  assert.match(html, /0x87b3520/);
  assert.match(html, /135 shifts: an entry on the way is not present/);
  assert.match(html, /11 shifts: maps to another physical address/);
  assert.match(html, /2,150 reads/);
  const run = m.run();
  const mem = r.memory();
  const miss = r.view(run, mem, { la57: true, attempt: 140 });
  assert.match(r.probeHtml(run, mem, { la57: true, attempt: 140 }, miss.p), /14 MiB below the banner/);
  assert.doesNotMatch(r.resultHtml(run, mem, { la57: true, attempt: 140 }, miss.p), /vw-ps/);
  const four = r.view(run, mem, { la57: false, attempt: 147 });
  assert.match(r.probeHtml(run, mem, { la57: false, attempt: 147 }, four.p), /really the PML4 table/);
  assert.match(r.legend(four.probes), /147 shifts: needs a word the original run never read/);
  const cap = r.render({ caption: "A <b>caption</b>" });
  assert.match(cap, /<figcaption>A &lt;b&gt;caption&lt;\/b&gt;<\/figcaption>/);
  assert.match(cap, /paused QEMU 8\.2 TCG guest/); // provenance stays when the caption is replaced
});

test("no em dashes or exclamation marks in the figure's text", () => {
  for (const la57 of [true, false]) for (const attempt of [1, 136, 147]) {
    const run = m.run();
    const mem = r.memory();
    const st = { la57, attempt };
    const v = r.view(run, mem, st);
    const html = r.render({}) + r.probeHtml(run, mem, st, v.p) + r.resultHtml(run, mem, st, v.p) + r.legend(v.probes);
    assert.doesNotMatch(html, /—/);
    assert.doesNotMatch(html.replace(/<!--.*?-->/g, ""), /!/);
  }
});
