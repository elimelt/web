// Checks the ASMD chart figure against two independent references:
// - asm-stepper.fixture.json holds cycle-by-cycle traces of the Yosys
//   gate-level netlists synthesized from the note's SystemVerilog (gcd.sv and
//   gcd_bin.sv, W = 8), simulated by verify.py in the note's experiments
//   directory, plus that run's latency statistics over all 65,025 pairs;
// - closed forms: Euclid's remainder algorithm for the result, and the sum of
//   its partial quotients plus one for the subtractive latency.
// The chart's text is checked to fit its boxes at the desktop and phone font
// sizes, and its edges to avoid boxes they do not connect.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox, width } from "./svg-text.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(readFileSync(path.join(here, "asm-stepper.fixture.json"), "utf8"));
const m = await load("components/asm-stepper/model.ts");
const r = await load("components/asm-stepper/render.ts");

const STATE_NUM = { S_idle: 0, S_calc: 1, S_shift: 2 };
const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
const quotientLatency = (x, y) => {
  let s = 0;
  while (y) {
    s += Math.floor(x / y);
    [x, y] = [y, x % y];
  }
  return s + 1;
};

for (const design of m.DESIGNS) {
  test(`${design}: every cycle matches the gate-level netlist`, () => {
    const { signals, pairs } = fx.designs[design];
    assert.ok(pairs.length >= 5);
    for (const p of pairs) {
      const t = m.trace(design, p.x, p.y);
      assert.equal(t.length, p.rows.length, `(${p.x}, ${p.y}) cycles`);
      p.rows.forEach((row, k) => {
        const c = t[k];
        signals.forEach((s, j) => {
          const want = row[j];
          let got;
          if (s === "state") got = STATE_NUM[c.state];
          else if (["a", "b", "k"].includes(s)) {
            if (k === 0) return; // contents before the first load are not shown
            got = c.regs[s];
          } else got = +c.asserted.includes(s);
          assert.equal(got, want, `(${p.x}, ${p.y}) cycle ${k} ${s}`);
        });
      });
    }
  });

  test(`${design}: all 8-bit pairs give the gcd, with the netlist's latency statistics`, () => {
    const lat = [];
    let worst = [0, 0, 0];
    for (let x = 1; x < 256; x++) {
      for (let y = 1; y < 256; y++) {
        const t = m.trace(design, x, y);
        assert.equal(m.gcdResult(t), gcd(x, y));
        const l = m.latency(t);
        if (design === "subtractive") assert.equal(l, quotientLatency(x, y));
        lat.push(l);
        if (l > worst[0]) worst = [l, x, y];
      }
    }
    const ex = fx.designs[design].exhaustive;
    assert.equal(lat.length, ex.pairs);
    assert.ok(Math.abs(lat.reduce((s, v) => s + v, 0) / lat.length - ex.latency_mean) < 1e-9);
    assert.equal(lat.sort((a, b) => a - b)[(lat.length - 1) / 2], ex.latency_median);
    assert.deepEqual(worst, [ex.latency_max, ...ex.argmax]);
  });

  test(`${design}: the chart is a well-formed ASM chart`, () => {
    const spec = m.SPECS[design];
    for (const n of spec.nodes) {
      const out = spec.edges.filter((e) => e.from === n.id);
      if (n.kind === "dec") assert.deepEqual(out.map((e) => e.exit).sort(), [0, 1], n.id);
      else if (n.kind === "conn") assert.equal(out.length, 0, n.id);
      else assert.equal(out.length, 1, n.id);
      if (n.kind === "out") assert.ok(spec.controls.some((c) => c.name === n.label), n.label);
      if (n.kind === "dec") assert.ok([...spec.status, "start"].includes(n.label), n.label);
    }
    // Every exit path of every block, under every status combination, reaches
    // a state without passing through another state box.
    const states = spec.nodes.filter((n) => n.kind === "state");
    const combos = 1 << (spec.status.length + 1);
    for (const s of states) {
      for (let v = 0; v < combos; v++) {
        let id = s.id;
        for (let guard = 0; ; guard++) {
          assert.ok(guard < 20);
          const n = spec.nodes.find((q) => q.id === id);
          const sigs = [...spec.status, "start"];
          const e = spec.edges.find((q) => q.from === id && (n.kind !== "dec" || q.exit === (v >> sigs.indexOf(n.label)) % 2));
          const to = spec.nodes.find((q) => q.id === e.to);
          if (to.kind === "state" || to.kind === "conn") break;
          id = to.id;
        }
      }
    }
  });
}

const SIZES = {
  desktop: { "asm-name": 10.5, "asm-moore": 9.5, "asm-conn-t": 9.5, "asm-exit": 9.5 },
  phone: { "asm-name": 11.5, "asm-moore": 10.5, "asm-conn-t": 10.5, "asm-exit": 10.5 },
};
// The labels are set in the site's monospace font; 0.6 em per character
// covers IBM Plex Mono and the usual fallbacks.
const MONO = 0.6 * 1.05;

for (const design of m.DESIGNS) {
  for (const [where, sizes] of Object.entries(SIZES)) {
    test(`${design}: chart text fits its boxes and the viewBox (${where})`, () => {
      const spec = m.SPECS[design];
      const svg = r.chart(spec, m.trace(design, 12, 18)[0]);
      const boxes = texts(svg, sizes).map((b) => {
        if (b.size === sizes["asm-name"]) {
          const w = b.label.length * MONO * b.size;
          const cx = (b.x1 + b.x2) / 2;
          return { ...b, x1: cx - w / 2, x2: cx + w / 2 };
        }
        return b;
      });
      assert.deepEqual(overflow(boxes, viewBox(svg)), []);
      assert.deepEqual(overlaps(boxes, 0.5), []);
      for (const n of spec.nodes) {
        const [w, h] = m.SIZE[n.kind];
        const mono = n.kind !== "conn";
        const tw = mono ? n.label.length * MONO * sizes["asm-name"] : width(n.label, sizes["asm-conn-t"]);
        // A diamond is narrower away from its middle row; allow for the text's half height.
        const avail = n.kind === "dec" ? w * (1 - (0.45 * sizes["asm-name"]) / (h / 2)) : w - 6;
        assert.ok(tw <= avail, `${n.label} is ${tw.toFixed(1)} wide in a ${avail.toFixed(1)} space`);
        if (n.moore) assert.ok(width(n.moore, sizes["asm-moore"]) <= w - 6);
      }
    });
  }

  test(`${design}: edges start and end on node outlines and cross no other node`, () => {
    const spec = m.SPECS[design];
    const box = (n) => {
      const [w, h] = m.SIZE[n.kind];
      return { x1: n.x - w / 2, x2: n.x + w / 2, y1: n.y - h / 2, y2: n.y + h / 2 };
    };
    const onOutline = ([x, y], n) => {
      const b = box(n);
      const inX = x >= b.x1 - 0.01 && x <= b.x2 + 0.01;
      const inY = y >= b.y1 - 0.01 && y <= b.y2 + 0.01;
      return inX && inY && (Math.abs(x - b.x1) < 0.01 || Math.abs(x - b.x2) < 0.01 || Math.abs(y - b.y1) < 0.01 || Math.abs(y - b.y2) < 0.01);
    };
    spec.edges.forEach((e) => {
      const from = spec.nodes.find((n) => n.id === e.from);
      const to = spec.nodes.find((n) => n.id === e.to);
      assert.ok(onOutline(e.pts[0], from), `${e.from}->${e.to} start`);
      assert.ok(onOutline(e.pts.at(-1), to), `${e.from}->${e.to} end`);
      for (let k = 1; k < e.pts.length; k++) {
        const [a, b] = [e.pts[k - 1], e.pts[k]];
        assert.ok(a[0] === b[0] || a[1] === b[1], "segments are horizontal or vertical");
        for (const n of spec.nodes) {
          if (n === from || n === to) continue;
          const q = box(n);
          const sx1 = Math.min(a[0], b[0]), sx2 = Math.max(a[0], b[0]);
          const sy1 = Math.min(a[1], b[1]), sy2 = Math.max(a[1], b[1]);
          const hit = sx1 < q.x2 && sx2 > q.x1 && sy1 < q.y2 && sy2 > q.y1;
          assert.ok(!hit, `${e.from}->${e.to} crosses ${n.id}`);
        }
      }
    });
  });
}

for (const design of m.DESIGNS) {
  for (const [where, sizes] of Object.entries(SIZES)) {
    test(`${design}: each 0/1 exit label sits by its own diamond, clear of other boxes (${where})`, () => {
      const spec = m.SPECS[design];
      const svg = r.chart(spec, m.trace(design, 12, 18)[0]);
      const pairs = [...svg.matchAll(/<polyline points="([^"]+)"\/>(?:(?!<\/g>).)*<\/g>(<text class="asm-exit"[^>]*>[01]<\/text>)/g)];
      assert.equal(pairs.length, spec.edges.filter((e) => e.exit !== undefined).length);
      for (const [, points, label] of pairs) {
        const p = points.split(" ").map((q) => q.split(",").map(Number));
        const e = spec.edges.find((d) => d.pts.map((q) => q.join(",")).join(" ") === points);
        const from = spec.nodes.find((n) => n.id === e.from);
        const [w, h] = m.SIZE[from.kind];
        // The exit's first segment leads away from the diamond, not back across it.
        const [dx, dy] = [p[1][0] - p[0][0], p[1][1] - p[0][1]];
        if (p[0][0] === from.x - w / 2) assert.ok(dx < 0, `${e.from}->${e.to} leaves to the left`);
        else if (p[0][0] === from.x + w / 2) assert.ok(dx > 0, `${e.from}->${e.to} leaves to the right`);
        else assert.ok(dy > 0 && p[0][1] === from.y + h / 2, `${e.from}->${e.to} leaves downward`);
        const [b] = texts(label, sizes);
        for (const n of spec.nodes) {
          if (n.id === e.from || n.id === e.to) continue;
          const [nw, nh] = m.SIZE[n.kind];
          const gap = Math.max(n.x - nw / 2 - b.x2, b.x1 - (n.x + nw / 2), n.y - nh / 2 - b.y2, b.y1 - (n.y + nh / 2));
          assert.ok(gap >= 8, `${e.from} exit ${e.exit} label is ${gap.toFixed(1)} from ${n.id}`);
        }
      }
    });
  }
}

test("render: build-time markup is a finished figure with disabled controls", () => {
  for (const design of m.DESIGNS) {
    const html = r.render({ design, x: 12, y: 18 });
    const t = m.trace(design, 12, 18);
    for (const p of ["chart", "controls", "trace", "summary", "explain"]) assert.match(html, new RegExp(`data-part="${p}"`));
    assert.match(html, /name="x" min="1" max="255" step="1" value="12" inputmode="numeric" disabled/);
    assert.doesNotMatch(html, /\bid="/);
    // One trace row per cycle, its cycle number a disabled button; the first S_calc cycle is selected.
    assert.equal((html.match(/<button type="button" name="cycle"/g) ?? []).length, t.length);
    assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 1);
    assert.match(html, /<tr class="sel"><td><button type="button" name="cycle" value="1" aria-pressed="true" aria-label="Cycle 1" disabled>/);
    assert.equal(t[r.FIRST].state, "S_calc");
    assert.doesNotMatch(html, /undefined|NaN/);
  }
  assert.match(r.render({ design: "subtractive", x: 999, y: -3 }), /data-x="12" data-y="18"/);
});

test("the trace table and the signal counts agree with the trace, and the summary compares the designs", () => {
  for (const design of m.DESIGNS) {
    const spec = m.SPECS[design];
    for (const [x, y] of [[12, 18], [1, 255], [128, 129], [200, 200]]) {
      const t = m.trace(design, x, y);
      const table = r.traceTable(spec, t, 0);
      assert.equal((table.match(/<tr( class="sel")?><td>/g) ?? []).length, t.length);
      // Each row shows the register values held during its cycle.
      t.forEach((c) => {
        if (!c.regs) return;
        const cells = spec.regs.map((reg) => `<td>${c.regs[reg]}</td>`).join("");
        assert.ok(table.includes(`<td><code>${c.state}</code></td>${cells}`), `${design} (${x}, ${y}) cycle ${c.index}`);
      });
      // Counts: S_idle asserts ready twice; the subtractive circuit asserts sub_a and sub_b once per subtraction.
      const n = r.counts(spec, t);
      assert.equal(n.ready, 2);
      assert.equal(n.load, 1);
      // The latency counts one more S_calc cycle (the final a = b test) and S_idle at the start.
      if (design === "subtractive") assert.equal(n.sub_a + n.sub_b, quotientLatency(x, y) - 2, `(${x}, ${y})`);
      const other = design === "binary" ? "subtractive" : "binary";
      assert.equal(
        r.summary(spec, t, x, y),
        `gcd(${x}, ${y}) = ${gcd(x, y)} after ${t.length - 1} cycles from start to ready. The ${other} circuit takes ${m.trace(other, x, y).length - 1} on the same inputs.`,
      );
    }
  }
});

test("explanations: one per cycle, with the final result", () => {
  for (const design of m.DESIGNS) {
    const spec = m.SPECS[design];
    for (const [x, y] of [[12, 18], [1, 255], [128, 129], [200, 200]]) {
      const t = m.trace(design, x, y);
      t.forEach((_, i) => {
        const s = r.explain(spec, t, i, x, y);
        assert.ok(s.length > 20 && s.length < 260, s);
        assert.doesNotMatch(s, /undefined|NaN/);
      });
      assert.match(r.explain(spec, t, t.length - 1, x, y), new RegExp(`a\\s=\\s${gcd(x, y)}, which is gcd\\(${x}, ${y}\\)`));
    }
  }
});
