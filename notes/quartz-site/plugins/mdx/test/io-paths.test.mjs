// Checks the I/O path explorer against the harness output beside the note:
// every median, range and counter it shows is recomputed here from the raw
// JSON lines (a second implementation of analyze.py), the counted system calls
// match the closed form for each path, and the static figure draws one row per
// recorded path with its copies, stages and counters.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/systems/performance/streaming-experiments");
const lines = (f) =>
  readFileSync(path.join(dir, f), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const io = lines("iopath-results.jsonl");
const scans = lines("formats-results.jsonl");
const files = JSON.parse(readFileSync(path.join(dir, "formats-files.json"), "utf8"));
const m = await load("components/io-paths/model.ts");
const r = await load("components/io-paths/render.ts");

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const GiB = 2 ** 30;

test("throughput, CPU time and counters match the raw I/O runs", () => {
  const keys = new Set(io.filter((x) => x.mode !== "getpid").map((x) => `${x.mode}-${x.arg}`));
  assert.equal(Object.keys(m.DATA.io).length, keys.size);
  for (const key of keys) {
    const runs = io.filter((x) => `${x.mode}-${x.arg}` === key);
    const d = m.DATA.io[key];
    assert.equal(d.runs, runs.length);
    assert.ok(d.runs >= 9, key);
    const gbs = runs.map((x) => x.bytes / x.sec / 1e9);
    close(d.gbs[0], median(gbs), 0.006, `${key} median`);
    close(d.gbs[1], Math.min(...gbs), 0.006, `${key} min`);
    close(d.gbs[2], Math.max(...gbs), 0.006, `${key} max`);
    close(d.cpu_s[0], median(runs.map((x) => x.utime + x.stime)), 0.0006, `${key} cpu`);
    if (runs[0].rx_utime !== undefined) close(d.rx_cpu_s[0], median(runs.map((x) => x.rx_utime + x.rx_stime)), 0.0006, `${key} rx`);
    assert.equal(d.syscalls, median(runs.map((x) => x.syscalls)));
    assert.equal(d.minflt, median(runs.map((x) => x.minflt)));
    assert.equal(d.bytes, GiB);
  }
  const ns = io.filter((x) => x.mode === "getpid").map((x) => (x.sec / x.syscalls) * 1e9);
  close(m.DATA.getpid_ns[0], median(ns), 0.06, "getpid");
});

test("counted system calls follow from each path's loop", () => {
  for (const b of m.READ_BUFS) {
    // open, fadvise, close, one read per buffer and the read that returns 0
    assert.equal(m.DATA.io[`read-${b}`].syscalls, GiB / b + 1 + 3, `read ${b}`);
  }
  for (const p of ["", "unix-"]) {
    // open, fstat, one sendfile for the whole file, close, shutdown
    assert.equal(m.DATA.io[`send-${p}sendfile`].syscalls, 5);
    // 128 KiB reads, each written whole by a blocking write, plus the EOF read
    assert.ok(m.DATA.io[`send-${p}rw`].syscalls >= 2 * (GiB / 131072) + 1 + 4);
    // 1 MiB splices into the pipe and at least as many out of it
    assert.ok(m.DATA.io[`send-${p}splice`].syscalls >= 2 * (GiB / 2 ** 20) + 1 + 4);
  }
  // Fault-around maps 64 KiB per minor fault: 16,384 faults for 1 GiB, plus a few for the program.
  for (const k of ["mmap-none", "mmap-seq", "mmap-rand", "mmap-populate"]) {
    const f = m.DATA.io[k].minflt;
    assert.ok(f >= GiB / 65536 && f < GiB / 65536 + 8, `${k} faults ${f}`);
  }
});

test("format scans match the raw runs and the files", () => {
  const keys = new Set(scans.map((x) => `${x.format}/${x.what}`));
  assert.equal(Object.keys(m.DATA.formats.scans).length, keys.size);
  for (const key of keys) {
    const runs = scans.filter((x) => `${x.format}/${x.what}` === key);
    const d = m.DATA.formats.scans[key];
    assert.equal(d.runs, runs.length);
    const ms = runs.map((x) => x.sec * 1e3);
    close(d.ms[0], median(ms), 0.0006, `${key} median`);
    close(d.ms[1], Math.min(...ms), 0.0006, `${key} min`);
    close(d.ms[2], Math.max(...ms), 0.0006, `${key} max`);
    assert.equal(d.pool_bytes, median(runs.map((x) => x.pool_bytes)));
    assert.equal(d.rchar, median(runs.map((x) => x.rchar)));
    assert.ok(runs.every((x) => x.rows === files.rows && x.check === runs[0].check), key);
  }
  const s = m.DATA.formats.scans;
  // CSV reads the whole file through read() even for one column; mapped Arrow reads only the footer.
  for (const w of ["table", "column"]) {
    close(s[`csv/${w}`].rchar, files.files.csv, 200, `csv ${w}`);
    assert.ok(s[`feather-none/${w}`].rchar < 200);
    assert.equal(s[`feather-none/${w}`].pool_bytes, 0);
  }
  // One int64 column of n rows is 8n bytes; the projected reads materialize about that much.
  for (const f of ["csv", "parquet-snappy", "parquet-none", "feather-lz4"]) {
    const pb = s[`${f}/column`].pool_bytes;
    assert.ok(pb >= 8 * files.rows && pb < 8 * files.rows * 1.5, `${f} column pool ${pb}`);
  }
});

test("rows and bars", () => {
  for (const g of m.GROUPS) {
    for (const what of g === "format" ? ["table", "column"] : ["table"]) {
      for (const row of m.rows(g, what)) {
        const [med, lo, hi] = row.value;
        assert.ok(lo <= med && med <= hi, row.id);
        for (const v of row.value) {
          const f = m.frac(g, v);
          assert.ok(f > 0 && f <= 1, `${g} ${row.id} ${v}`);
        }
      }
    }
  }
  // Bars are ordered like the values they show.
  const rd = m.rows("read");
  for (let i = 0; i < rd.length; i++) {
    for (let j = 0; j < rd.length; j++) {
      if (rd[i].value[0] < rd[j].value[0]) assert.ok(m.frac("read", rd[i].value[0]) < m.frac("read", rd[j].value[0]));
    }
  }
});

test("copies per GiB follow the system calls each path uses", () => {
  const copies = (id) => m.rows("socket").find((x) => x.id === id).stages.reduce((a, st) => a + st.bytes, 0) / GiB;
  for (const p of ["", "unix-"]) {
    assert.equal(copies(`send-${p}rw`), 3);
    assert.equal(copies(`send-${p}mmapw`), 2);
    assert.equal(copies(`send-${p}sendfile`), 1);
    assert.equal(copies(`send-${p}splice`), 1);
  }
  for (const row of m.rows("read")) {
    assert.equal(row.stages.reduce((a, st) => a + st.bytes, 0) / GiB, row.id.startsWith("read") ? 1 : 0);
  }
});

test("the static figure has one row per path, with its copies, stages and counters", () => {
  const count = (html, re) => (html.match(re) || []).length;
  for (const group of ["read", "socket"]) {
    const html = r.render({ group });
    const rows = m.rows(group);
    assert.ok(html.includes(`data-group="${group}"`));
    assert.equal(count(html, /class="iop-row"/g), rows.length);
    // one bar and one range line per row, and every stage of every row as a chip
    assert.equal(count(html, /class="iop-bar /g), rows.length);
    assert.equal(count(html, /class="iop-range /g), rows.length);
    assert.equal(count(html, /class="iop-chip /g), rows.reduce((a, x) => a + x.stages.length, 0));
    const copies = [...html.matchAll(/<span class="iop-copies" aria-hidden="true">(\d+)<\/span>/g)].map((x) => Number(x[1]));
    assert.deepEqual(copies, rows.map((x) => r.copies(x)));
    for (const row of rows) for (const c of row.counters) assert.ok(html.includes(c), `${row.id}: ${c}`);
  }
  // The format group draws the whole table and one column on each format's row.
  const fmt = r.render({ group: "format" });
  assert.equal(count(fmt, /class="iop-row"/g), m.FORMATS.length);
  assert.equal(count(fmt, /class="iop-bar iop-table"/g), m.FORMATS.length);
  assert.equal(count(fmt, /class="iop-bar iop-column"/g), m.FORMATS.length);
  assert.ok(fmt.includes("56.7 ms") && fmt.includes("31.9 ms"), "CSV medians the note quotes");
  for (const group of ["read", "socket", "format"]) {
    const html = r.render({ group });
    assert.ok(!/<(button|input|select)\b/.test(html), "a static figure has no controls");
    assert.ok(!/\bid="/.test(html), "no page-global ids");
    assert.ok(!/NaN|undefined/.test(html));
    assert.ok(html.includes("Measured, not simulated"));
  }
});
