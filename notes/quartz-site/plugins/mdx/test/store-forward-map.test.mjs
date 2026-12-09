// Checks the store-to-load forwarding map against independent references:
// the summary that summarize.py computed from the harness's raw CSV files
// (replayed values), byte sets enumerated one byte at a time (geometry), and
// the forwarding rules the note states, re-derived here from the summary.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/performance/microbenchmarks/store_fwd-experiments");
const summary = JSON.parse(readFileSync(path.join(exp, "summary.json"), "utf8"));
const m = await load("components/store-forward-map/model.ts");
const r = await load("components/store-forward-map/render.ts");
const W = [1, 2, 4, 8, 16, 32, 64];

// Independent geometry: enumerate bytes.
function bytesOf(start, len) {
  const out = new Set();
  for (let i = 0; i < len; i++) out.add(start + i);
  return out;
}
function refCell(s, l, d) {
  const st = bytesOf(0, s);
  const ld = [...bytesOf(d, l)];
  const shared = ld.filter((b) => st.has(b)).length;
  const so = s === 64 ? 0 : 32;
  const lines = new Set(ld.map((b) => Math.floor((so + b) / 64)));
  return { shared, rel: shared === 0 ? "disjoint" : shared === l ? "contained" : "partial", split: lines.size > 1 };
}
const med = (s, l, d) => summary.grid[`${s}x${l}`][d + l][0];

test("every measured cell is replayed exactly", () => {
  assert.equal(m.SAMPLES, summary.samples_per_cell);
  for (const s of W) {
    for (const l of W) {
      const cells = m.cells(s, l);
      const ref = summary.grid[`${s}x${l}`];
      assert.equal(cells.length, s + l + 1);
      assert.equal(ref.length, s + l + 1);
      cells.forEach((c, i) => {
        assert.equal(c.d, i - l);
        assert.deepEqual([c.med, c.q1, c.q3], ref[i], `${s}x${l} d=${c.d}`);
        assert.ok(c.q1 <= c.med && c.med <= c.q3, `${s}x${l} d=${c.d} quartiles ordered`);
      });
    }
  }
});

test("geometry matches byte-set enumeration", () => {
  for (const s of W) {
    for (const l of W) {
      for (const c of m.cells(s, l)) {
        const ref = refCell(s, l, c.d);
        assert.equal(c.overlap, ref.shared, `${s}x${l} d=${c.d} overlap`);
        assert.equal(c.rel, ref.rel, `${s}x${l} d=${c.d} relation`);
        assert.equal(c.split, ref.split, `${s}x${l} d=${c.d} line split`);
      }
    }
  }
});

test("outcomes follow the thresholds and the matrix counts them", () => {
  for (const s of W) {
    for (const l of W) {
      let contained = 0;
      let fwd = 0;
      for (const c of m.cells(s, l)) {
        const want = c.rel === "disjoint" ? "independent" : c.med < 2.5 ? "zero" : c.med < 12 ? "forwarded" : "blocked";
        assert.equal(c.outcome, want);
        if (c.rel === "contained") {
          contained++;
          if (c.med < 12) fwd++;
        }
      }
      assert.deepEqual(m.pairSummary(s, l), { contained, forwarded: fwd });
      assert.equal(contained, l <= s ? s - l + 1 : 0);
    }
  }
});

// The rules stated in the note, checked against the measured medians.
test("note: disjoint loads never wait and partial overlaps always fail", () => {
  for (const s of W) {
    for (const l of W) {
      for (let d = -l; d <= s; d++) {
        const ref = refCell(s, l, d);
        if (ref.rel === "disjoint") assert.ok(med(s, l, d) < 2.5, `${s}x${l} d=${d} disjoint`);
        if (ref.rel === "partial") assert.ok(med(s, l, d) >= 12, `${s}x${l} d=${d} partial`);
      }
    }
  }
});

test("note: GPR stores forward every contained load; zero latency only at d=0 for 1, 4 and 8 bytes", () => {
  for (const s of [1, 2, 4, 8]) {
    for (const l of [1, 2, 4, 8]) {
      for (let d = 0; d <= s - l; d++) {
        const v = med(s, l, d);
        assert.ok(v < 12, `${s}x${l} d=${d} forwards`);
        const zero = d === 0 && s !== 2 && l !== 2;
        assert.equal(v < 2.5, zero, `${s}x${l} d=${d} zero-latency is ${zero}`);
      }
    }
  }
});

test("note: vector stores forward a contained load only under the measured alignment rules", () => {
  for (const s of [16, 32, 64]) {
    for (const l of W) {
      for (let d = 0; d <= s - l; d++) {
        let ok;
        if (s === 64 && l < 16 && d + l > 32) ok = false; // narrow loads from the upper half
        else if (l >= 8) ok = d % l === 0; // aligned to its own size within the store
        else if (l === 4) ok = Math.floor(d / 8) === Math.floor((d + 3) / 8); // inside one 8-byte chunk
        else if (l === 2) ok = (d + 1) % 8 !== 0 || d + 1 === 8; // crossing 8 forwards, 16/24/32 does not
        else ok = true;
        assert.equal(med(s, l, d) < 12, ok, `${s}x${l} d=${d}`);
        assert.ok(med(s, l, d) >= 2.5, `${s}x${l} d=${d} never zero-latency`);
      }
    }
  }
});

test("render: matrix, bars, defaults and fallbacks", () => {
  const html = r.render({});
  assert.equal((html.match(/name="pair-/g) || []).length, 49);
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 1);
  assert.match(html, /name="pair-16-4"[^>]*aria-pressed="true"/);
  assert.equal((html.match(/class="stfwd-bar /g) || []).length, 16 + 4 + 1);
  assert.doesNotMatch(html, /\bid="/, "no page-global ids");
  const big = r.render({ store: 64, load: 64, offset: -64 });
  assert.equal((big.match(/class="stfwd-bar /g) || []).length, 129);
  assert.match(big, /value="-64"/);
  const bad = r.render({ store: 3, load: 100, offset: 999 });
  assert.match(bad, /name="pair-16-4"[^>]*aria-pressed="true"/);
  assert.match(bad, /value="16"/);
  for (const narrow of [false, true]) {
    for (const s of W) for (const l of W) for (const d of [-l, 0, s]) {
      const st = { s, l, d };
      assert.ok(r.chartSvg(st, narrow).includes("stfwd-selcol"));
      assert.ok(r.bytesSvg(st, narrow).startsWith("<svg"));
      const text = r.readoutHtml(st);
      assert.match(text, new RegExp(`${m.cellAt(s, l, d).med >= 10 ? m.cellAt(s, l, d).med.toFixed(1) : m.cellAt(s, l, d).med.toFixed(2)} cycles`));
      assert.doesNotMatch(text, /\+-|- \d/, "true minus signs");
    }
  }
});

test("the rotated y-axis title clears the widest tick label", () => {
  // CSS sizes: ticks 12px wide / 13px narrow, title 12.5px / 13.5px.
  for (const [narrow, tickPx, titlePx] of [[false, 12, 12.5], [true, 13, 13.5]]) {
    const svg = r.chartSvg({ s: 16, l: 4, d: 0 }, narrow);
    const tickX = Number(svg.match(/class="stfwd-tick" x="([\d.]+)"[^>]*text-anchor="end">30</)[1]);
    const titleX = Number(svg.match(/class="stfwd-axtitle" x="([\d.]+)"[^>]*transform="rotate/)[1]);
    const tickLeft = tickX - 2 * 0.62 * tickPx; // two digits
    const titleRight = titleX + 0.3 * titlePx; // descenders of the rotated text
    assert.ok(tickLeft - titleRight >= 8, `gap ${tickLeft - titleRight} (narrow=${narrow})`);
  }
  // A load sharing no byte with the store is filled like the legend's swatch.
  assert.match(r.bytesSvg({ s: 32, l: 4, d: 32 }), /stfwd-ov stfwd-o-independent/);
  assert.doesNotMatch(r.render(), /▲/);
});
