import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FRAMES, MAX, MIN, PERIOD, aligned, marks, stream } from "./FrameRows/model.ts";
import { sentence, svg } from "./FrameRows/render.ts";
import { ESC, FLAG, MESSAGES, arrived, boundaries, checked, cobs, damage, fcs, flip, hex, receive, receiveBits, send, sendBits, stuff, uncobs, unescape, type Cell } from "./FrameWire/model.ts";
import { bitsHtml, parse, render, verdict } from "./FrameWire/render.ts";
import reference from "./reference.json" with { type: "json" };

const bytes = (h: string) => (h.match(/../g) ?? []).map((x) => parseInt(x, 16));
const vals = (c: Cell[]) => c.map((x) => x.v);
const state = (scheme: "count" | "flag" | "cobs", s: string) => {
  const { at, bit } = parse(s);
  return flip(scheme, at, bit);
};
const LONG = [0, 1, 2].flatMap(() => MESSAGES);

test("COBS, escapes, bit stuffing and the check match the references", () => {
  for (const c of reference.cases) {
    const d = bytes(c.data);
    // The cobs package leaves out the last 01 after a full run of 254.
    const tail = d.length - 1 - d.lastIndexOf(0);
    const want = bytes(c.cobs).concat(tail > 0 && tail % 254 === 0 ? [1] : []);
    assert.deepEqual(cobs(d), want);
    assert.deepEqual(uncobs(cobs(d)), d);
    assert.deepEqual(uncobs(bytes(c.cobs)), d);
    assert.deepEqual(unescape(bytes(c.ppp0)), d);
    assert.equal(fcs(d), c.fcs16);
    if (c.hdlc !== null) assert.equal(stuff(d.flatMap((b) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (b >> k) & 1))).join(""), c.hdlc);
  }
});

test("undamaged, all four messages arrive under every scheme", () => {
  const all = [true, true, true, true];
  for (const s of ["count", "flag", "cobs", "clock"] as const) assert.deepEqual(flip(s, -1, 0).ok, all, s);
  assert.deepEqual(arrived(receiveBits(sendBits()), MESSAGES.map((m) => m.bytes)).ok, all);
  for (const s of ["flag", "cobs"] as const) {
    const body = send(s).filter((c) => c.kind !== "mark").map((c) => c.v);
    assert.ok(!body.includes(s === "flag" ? FLAG : 0));
  }
});

test("the count: 4 became 5, nothing arrives, 108 bytes to wait for", () => {
  const o = state("count", "0,0");
  assert.equal(o.cells[0].v, 5);
  assert.equal(o.cells[o.segments[1].start].v, 0x7b);
  assert.equal(verdict(o), "0 of 4 messages arrive. The receiver is still waiting for 108 more bytes.");
  assert.deepEqual(state("count", "2,0").ok, [false, true, true, true]);
});

test("the flag: a lost one costs two, a false one costs one", () => {
  assert.equal(send("flag")[8].kind, "mark");
  assert.deepEqual(state("flag", "8,0").ok, [false, false, true, true]);
  const o = state("flag", "5,5");
  assert.equal(o.cells[5].v, FLAG);
  assert.equal(o.segments.length, 5);
  assert.deepEqual(o.ok, [false, true, true, true]);
});

test("COBS: a damaged pointer costs one, a damaged zero two", () => {
  assert.deepEqual(state("cobs", "0,0").ok, [false, true, true, true]);
  assert.equal(state("cobs", "0,0").cells[0].v, 6);
  assert.equal(send("cobs")[8 - 1].kind, "mark");
  assert.deepEqual(state("cobs", "7,0").ok, [false, false, true, true]);
});

test("the worst flips, over twelve messages", () => {
  const max = (s: Parameters<typeof damage>[0]) => Math.max(...damage(s, LONG).worst);
  assert.deepEqual(["flag", "cobs", "bits", "clock"].map((s) => max(s as "flag")), [2, 2, 2, 1]);
  // A damaged count loses all the messages from there on, but for 3 lucky flips of 96.
  let lucky = 0;
  const wire = send("count", LONG);
  wire.forEach((c, at) => {
    for (let bit = 0; bit < 8; bit++) {
      const lost = flip("count", at, bit, LONG).ok.filter((x) => !x).length;
      if (c.kind !== "mark") assert.equal(lost, 1);
      else if (lost !== LONG.length - c.msg) lucky++;
    }
  });
  assert.equal(lucky, 3);
  assert.equal(8 * wire.filter((c) => c.kind === "mark").length, 96);
  damage("count", LONG).worst.forEach((n, i) => assert.equal(n, wire[i].kind === "mark" ? LONG.length - wire[i].msg : 1));
  for (const s of ["count", "flag", "cobs", "bits", "clock"] as const) assert.equal(damage(s, LONG).forged, 0);
  const clock = send("clock", LONG);
  damage("clock", LONG).worst.forEach((n, i) => assert.equal(n, clock[i].kind === "mark" ? 0 : 1));
});

test("two flags between frames: no flip costs more than one", () => {
  const wire = vals(send("flag")).flatMap((v) => (v === FLAG ? [FLAG, FLAG] : [v]));
  const sent = MESSAGES.map((m) => m.bytes);
  let worst = 0;
  wire.forEach((_, i) => {
    for (let b = 0; b < 8; b++) {
      const w = [...wire];
      w[i] ^= 1 << b;
      const got = receive("flag", w).flatMap((s) => (s.got ? [s.got] : []));
      worst = Math.max(worst, arrived(got, sent).ok.filter((x) => !x).length);
    }
  });
  assert.equal(worst, 1);
});

test("numbers in the text", () => {
  const all = MESSAGES.flatMap((m) => m.bytes);
  assert.equal(all.length, 14);
  let cuts = 0;
  for (let a = 1; a < 14; a++) for (let b = a + 1; b < 14; b++) for (let c = b + 1; c < 14; c++) cuts++;
  assert.equal(cuts, 286);
  assert.deepEqual(cobs(checked([5, 0, 0, 42])).map(hex).join(" "), "02 05 01 04 2A D1 1C");
  assert.equal(ESC ^ 0x20, 0x5d);
  assert.equal(stuff([0, 1, 1, 1, 1, 1, 1, 0]).join(""), "011111010");
  assert.equal(checked([1]).length, 3);
});

test("rows: the marks line up at one width only, and a lost byte splits the column", () => {
  const at = marks(stream());
  assert.equal(at.length, 19);
  assert.equal(aligned(at, PERIOD), FRAMES);
  for (let w = MIN; w <= MAX; w++) if (w !== PERIOD) assert.ok(aligned(at, w) <= 3, String(w));
  assert.equal(aligned(marks(stream(true)), PERIOD), 7);
});

test("a byte that goes missing costs a flag or COBS no more than a flip, and a count everything", () => {
  const worst = (s: "count" | "flag" | "cobs") => {
    const wire = vals(send(s, LONG));
    return Math.max(
      ...wire.map((_, i) => {
        const got = receive(s, wire.toSpliced(i, 1)).flatMap((x) => (x.got ? [x.got] : []));
        return arrived(got, LONG.map((m) => m.bytes)).ok.filter((x) => !x).length;
      }),
    );
  };
  assert.deepEqual([worst("count"), worst("flag"), worst("cobs")], [12, 2, 2]);
});

test("only a boundary can cost more than its own message", () => {
  for (const s of ["count", "flag", "cobs", "bits"] as const) {
    const at = boundaries(s, LONG);
    const { worst } = damage(s, LONG);
    assert.equal(at.length, worst.length);
    worst.forEach((n, i) => assert.ok(n <= 1 || at[i], `${s} byte ${i}`));
    assert.ok(at.some((m, i) => m && worst[i] > 1));
  }
});

test("every figure says what can be pressed, explains its bars, and names the flipped byte", () => {
  for (const s of ["count", "flag", "cobs"] as const) {
    const html = render(s, "0,0");
    assert.match(html, /Press any byte to damage it/);
    for (const k of ["k-bar", "k-bad", "k-wait"]) assert.ok(html.includes(k), `${s} ${k}`);
    assert.match(bitsHtml(s, { at: 0, bit: 0 }), /Its bits, one flipped/);
  }
});

test("rows: a missing byte is said and drawn", () => {
  assert.ok(sentence(PERIOD, true).startsWith("One byte is missing at the red line."));
  assert.ok(svg(PERIOD, true).includes("fr-gone") && !svg(PERIOD, false).includes("fr-gone"));
});

test("the note only names states that exist, and its table is the measured one", () => {
  const note = readFileSync(new URL("../../../../../../content/systems/networks/2-direct-links/framing.mdx", import.meta.url), "utf8");
  for (const [, id, s] of note.matchAll(/<Try on="(count|flag|cobs)" do="([^"]+)"/g)) assert.ok(s === "none" || parse(s).at < send(id as "count").length, s);
  assert.ok(render("count", "0,0").includes("108"));
  const o = JSON.parse(readFileSync(new URL("../../../../../../content/systems/networks/2-direct-links/framing-experiments/overhead.json", import.meta.url), "utf8"));
  const row = (name: string) => note.match(new RegExp(`^\\| ${name}[^|]*\\|(.*)\\|$`, "m"))![1].split("|").map((x) => parseFloat(x));
  const near = (name: string, r: Record<string, { total_pct: number }>) =>
    ["ppp0", "pppdef", "hdlc", "cobs"].forEach((k, i) => assert.ok(Math.abs(row(name)[i] - r[k].total_pct) < (row(name)[i] >= 1 ? 0.051 : 0.0051), `${name} ${k} ${r[k].total_pct}`));
  near("Text", o.classes.text);
  near("Programs", o.classes.executable);
  near("Compressed", o.classes.compressed);
  near("IP packets", o.classes.packets);
});
