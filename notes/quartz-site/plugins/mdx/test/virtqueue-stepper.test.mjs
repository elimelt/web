// Checks the virtqueue stepper's split-ring simulation. vring_need_event is
// compared with a brute-force walk of the 16-bit interval [old, new); every
// tick is checked against protocol invariants written here from VIRTIO 1.2
// section 2.7 (index ordering modulo 2^16, descriptor ownership, completion
// exactly once, no lost wakeup or lost interrupt); the notification decisions
// are checked against the spec's own wording ("the idx ... was equal to
// used_event"); and an ablation that skips the re-enable shows the
// lost-wakeup check can fail.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/virtqueue-stepper/model.ts");
const r = await load("components/virtqueue-stepper/render.ts");
const { QSIZE } = m;
const u16 = (x) => ((x % 65536) + 65536) % 65536;

// Reference: walk every index the producer wrote, old, old+1, ..., new-1, with wraparound.
function needEventRef(event, nw, old) {
  for (let i = old; i !== nw; i = u16(i + 1)) if (i === event) return true;
  return false;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("vring_need_event matches a brute-force walk of the 16-bit interval", () => {
  const rnd = rng(42);
  const int = (n) => Math.floor(rnd() * n);
  let checked = 0;
  for (let k = 0; k < 20000; k++) {
    // Bias old toward the wrap point and the distances toward small values.
    const old = k % 3 === 0 ? u16(65536 - int(64)) : int(65536);
    const d = k % 50 === 0 ? int(65536) : int(40);
    const nw = u16(old + d);
    const event = k % 4 === 0 ? int(65536) : u16(old + int(2 * d + 8) - 4);
    assert.equal(m.vringNeedEvent(event, nw, old), needEventRef(event, nw, old), `event ${event} new ${nw} old ${old}`);
    checked++;
  }
  assert.equal(checked, 20000);
  // Hand-picked wrap cases.
  assert.equal(m.vringNeedEvent(65535, 1, 65534), true);
  assert.equal(m.vringNeedEvent(0, 1, 65535), true);
  assert.equal(m.vringNeedEvent(1, 1, 65535), false);
  assert.equal(m.vringNeedEvent(65534, 1, 65535), false);
  assert.equal(m.vringNeedEvent(5, 5, 5), false);
});

const CONFIGS = [];
for (const eventIdx of [false, true]) for (const batch of [1, 2, 3, 4, 5, 8]) for (const startIdx of [0, 65530]) CONFIGS.push({ eventIdx, batch, startIdx });

/** Runs until all `requests` are complete; returns the states. */
function drain(cfg, requests = 300) {
  const arrivals = m.schedule(cfg.batch, cfg.seed ?? 1, 100000);
  const out = [m.initial(cfg)];
  const c = { ...cfg, requests };
  while (out.length < 5000) {
    const s = m.step(out[out.length - 1], c, arrivals);
    out.push(s);
    if (s.generated === requests && s.completed === requests && s.irqArrives < 0 && s.kickArrives < 0 && !s.device.running) break;
  }
  return out;
}

function invariantErrors(s) {
  const errs = [];
  const { avail, used, driver, device } = s;
  if (u16(avail.idx - used.idx) > QSIZE) errs.push(`used.idx ${used.idx} ahead of avail.idx ${avail.idx}`);
  if (u16(avail.idx - device.lastAvail) > QSIZE) errs.push("last_avail_idx out of range");
  if (u16(used.idx - driver.lastUsed) > QSIZE) errs.push("last_used_idx out of range");
  if (u16(avail.idx - driver.lastUsed) > QSIZE) errs.push("more than QSIZE outstanding");
  // Descriptor ownership: every outstanding head is in exactly one place, and
  // the in-use descriptors are exactly the outstanding heads.
  const owned = [];
  for (let i = device.lastAvail; i !== avail.idx; i = u16(i + 1)) owned.push(avail.ring[i % QSIZE]);
  for (let i = driver.lastUsed; i !== used.idx; i = u16(i + 1)) owned.push(used.ring[i % QSIZE].id);
  if (new Set(owned).size !== owned.length) errs.push(`descriptor owned twice: ${owned}`);
  const inUse = s.desc.map((d, i) => (d === null ? -1 : i)).filter((i) => i >= 0);
  if ([...owned].sort().join() !== inUse.sort().join()) errs.push(`in use ${inUse} but outstanding ${owned}`);
  const free = s.desc.filter((d) => d === null).length;
  if (free + owned.length !== QSIZE) errs.push("free plus in flight is not QSIZE");
  // No lost wakeup: available work with the device asleep needs a kick on its way.
  if (!device.running && device.lastAvail !== avail.idx && s.kickArrives < 0) errs.push("lost wakeup");
  // No lost interrupt: unconsumed used entries need an interrupt on its way.
  if (driver.lastUsed !== used.idx && s.irqArrives < 0) errs.push("lost interrupt");
  return errs;
}

test("protocol invariants hold on every tick, across the 16-bit wrap", () => {
  for (const cfg of CONFIGS) {
    const states = drain(cfg);
    for (const s of states) assert.deepEqual(invariantErrors(s), [], `${JSON.stringify(cfg)} tick ${s.tick}`);
    const last = states[states.length - 1];
    assert.equal(last.completed, 300, JSON.stringify(cfg));
    if (cfg.startIdx) assert.ok(u16(last.avail.idx - cfg.startIdx) === 300 && last.avail.idx < cfg.startIdx, "the run wrapped");
  }
});

test("every submitted request completes exactly once", () => {
  for (const cfg of CONFIGS) {
    const done = drain(cfg).flatMap((s) => s.done);
    assert.deepEqual(
      [...done].sort((a, b) => a - b),
      Array.from({ length: 300 }, (_, i) => i),
      JSON.stringify(cfg),
    );
  }
});

test("notifications follow the spec's wording", () => {
  for (const cfg of CONFIGS) {
    const states = drain(cfg);
    for (let i = 1; i < states.length; i++) {
      const p = states[i - 1];
      const s = states[i];
      if (s.ev.served !== null) {
        // 2.7.7: with EVENT_IDX, interrupt iff the used idx the entry went to equals used_event;
        // without, iff NO_INTERRUPT is clear (the handler never leaves it set between ticks).
        const want = cfg.eventIdx ? p.used.idx === p.avail.usedEvent : (p.avail.flags & 1) === 0;
        assert.equal(s.ev.irq, want, `${JSON.stringify(cfg)} tick ${s.tick} interrupt`);
      }
      if (s.ev.added) {
        // 2.7.10: with EVENT_IDX, kick iff one of the avail idx values written equals avail_event.
        // The device phase runs first, so the end-of-tick avail_event is what the driver read.
        if (cfg.eventIdx) {
          let hit = false;
          for (let k = 0; k < s.ev.added; k++) if (u16(p.avail.idx + k) === s.used.availEvent) hit = true;
          assert.equal(s.ev.kicked, hit, `${JSON.stringify(cfg)} tick ${s.tick} kick`);
        }
        if (!cfg.eventIdx) assert.equal(s.ev.kicked, (s.used.flags & 1) === 0);
      }
      assert.equal(s.kicks - p.kicks, s.ev.kicked ? 1 : 0);
      assert.equal(s.interrupts - p.interrupts, s.ev.irq ? 1 : 0);
    }
  }
});

test("the lost-wakeup check catches a device that sleeps without re-enabling kicks", () => {
  for (const eventIdx of [false, true]) {
    const states = drain({ eventIdx, batch: 2, skipReenable: true });
    assert.ok(
      states.some((s) => invariantErrors(s).includes("lost wakeup")),
      `eventIdx ${eventIdx}: the ablation should stall`,
    );
    assert.ok(states[states.length - 1].completed < 300);
  }
});

test("EVENT_IDX with batches of 8 needs no more kicks per request than batches of 1", () => {
  const per = (cfg, f) => {
    const s = m.simulate(cfg, 4000)[4000];
    return f(s) / s.completed;
  };
  for (const ticks of [40, 120, 4000]) {
    const s8 = m.simulate({ eventIdx: true, batch: 8 }, ticks)[ticks];
    const s1 = m.simulate({ eventIdx: true, batch: 1 }, ticks)[ticks];
    assert.ok(s8.kicks / s8.completed <= s1.kicks / s1.completed, `at ${ticks} ticks`);
  }
  for (const batch of [1, 2, 4, 8]) {
    const k = (ei) => per({ eventIdx: ei, batch }, (s) => s.kicks);
    const i = (ei) => per({ eventIdx: ei, batch }, (s) => s.interrupts);
    assert.ok(k(true) <= k(false), `kicks, batch ${batch}`);
    assert.ok(i(true) < i(false), `interrupts, batch ${batch}`);
  }
});

test("the schedule offers the same mean load at every batch size", () => {
  for (const b of [1, 2, 4, 8]) {
    const n = m.schedule(b, 1, 20000).size * b;
    assert.ok(Math.abs(n / 20000 - m.LOAD) < 0.03, `batch ${b}: ${n / 20000}`);
  }
});

test("render is deterministic, has every part, and disables every control", () => {
  for (const preset of ["flags", "eventidx", "burst"]) {
    const html = r.render({ preset });
    assert.equal(r.render({ preset }), html);
    assert.match(html, /<figure class="vq"/);
    for (const name of ["timeline", "where", "rings", "actors", "counts", "event"]) assert.match(html, new RegExp(`data-part="${name}"`));
    // No step bar: the timeline is the tick control, and the table's eight buttons choose the batch size.
    assert.doesNotMatch(html, /name="(step|play|reset|mode)"/);
    const controls = html.match(/<(button|input|select)\b[^>]*>/g);
    assert.equal(controls.length, 8);
    for (const c of controls) assert.match(c, /\sdisabled/);
    for (const lay of ["wide", "narrow"]) assert.match(html, new RegExp(`<svg class="vq-tl vq-tl-${lay}"[^>]*role="slider" tabindex="-1" aria-disabled="true"`));
    assert.doesNotMatch(html, /\sid="/);
    assert.doesNotMatch(html, /NaN|undefined|—/);
  }
  assert.equal(r.render({ preset: "nonsense" }), r.render({ preset: "flags" }));
  assert.match(r.render({ caption: "A & B" }), /<figcaption>A &amp; B<\/figcaption>/);
  assert.match(r.render({ preset: "eventidx" }), /used_event <b>/);
  assert.doesNotMatch(r.render({ preset: "flags" }), /used_event <b>/);
});

test("the timeline draws both whole runs, and its coordinates map back to the tick and run", () => {
  for (const batch of [1, 4, 8]) {
    const body = r.timelineBody(batch, true, 40);
    const marks = (path) => (path.match(/M/g) ?? []).length;
    const kickPaths = [...body.matchAll(/<path class="vq-tl-kick" d="([^"]*)"/g)].map((x) => marks(x[1]));
    const irqPaths = [...body.matchAll(/<path class="vq-tl-irq" d="([^"]*)"/g)].map((x) => marks(x[1]));
    const flags = m.simulate({ eventIdx: false, batch }, m.MAX_TICKS)[m.MAX_TICKS];
    const ei = m.simulate({ eventIdx: true, batch }, m.MAX_TICKS)[m.MAX_TICKS];
    assert.deepEqual(kickPaths, [flags.kicks, ei.kicks]);
    assert.deepEqual(irqPaths, [flags.interrupts, ei.interrupts]);
    assert.equal((body.match(/class="vq-tl-sel"|vq-tl-sel"/g) ?? []).length, 1);
  }
  for (const lay of [r.WIDE, r.NARROW]) {
    for (let t = 0; t <= m.MAX_TICKS; t++) assert.equal(r.tickAt(r.tx(t, lay), lay), t);
    assert.equal(r.tickAt(0, lay), 0);
    assert.equal(r.tickAt(lay.w, lay), m.MAX_TICKS);
  }
  // the figure carries both drawings of the timeline, wide and narrow
  assert.equal((r.render({}).match(/<svg class="vq-tl vq-tl-(wide|narrow)"/g) ?? []).length, 2);
  for (const g of r.GROUPS) for (const y of [g.top + 1, ...g.rows, g.bottom - 1]) assert.equal(r.eventIdxAt(y), g.eventIdx);
});

test("the totals table matches the runs and the counts the note cites", () => {
  const html = r.runTable(1);
  assert.equal((html.match(/<tr>|<tr class/g) ?? []).length, 2 + 8);
  assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 1);
  const end = (eventIdx, batch) => m.simulate({ eventIdx, batch }, m.MAX_TICKS)[m.MAX_TICKS];
  // One request per batch: 84 interrupts under the flags, 47 with EVENT_IDX; kicks 28 and 18; 7 kicks for batches of 8.
  assert.equal(end(false, 1).interrupts, 84);
  assert.equal(end(true, 1).interrupts, 47);
  assert.equal(end(false, 1).kicks, 28);
  assert.equal(end(true, 1).kicks, 18);
  assert.equal(end(true, 8).kicks, 7);
  assert.match(html, /<td>83<\/td><td>28<\/td><td>84<\/td><td>18<\/td><td>47<\/td>/);
});

test("explanations stay within the reserved height", () => {
  let longest = 0;
  for (const eventIdx of [false, true])
    for (let batch = 1; batch <= 8; batch++) for (const s of m.simulate({ eventIdx, batch })) longest = Math.max(longest, r.eventText(s).length);
  assert.ok(longest <= 300, `longest explanation is ${longest} characters`);
});
