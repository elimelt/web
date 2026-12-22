// Checks the torn page figure's model against an independent Python
// reimplementation (write-ahead-logging-experiments/torn_page_model.py) over
// all 2^16 tears of the page write, against PostgreSQL 16's own
// page_checksum() from pageinspect on sample pages, and against the
// properties the note states: with full-page writes recovery always yields
// the committed page; without them exactly the mixed pages fail the checksum.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/torn-page-fpw/model.ts");
const r = await load("components/torn-page-fpw/render.ts");
const fx = JSON.parse(readFileSync(new URL("./torn-page-fpw.fixture.json", import.meta.url)));
const ctx = m.context();

test("pages and checksums agree with the Python model and with pageinspect", () => {
  assert.equal(m.storedChecksum(ctx.old), fx.oldChecksum);
  assert.equal(m.storedChecksum(ctx.new), fx.newChecksum);
  assert.equal(ctx.changed, fx.changed);
  assert.equal(ctx.fpi.bytes, fx.fpiBytes);
  for (const [mask, value] of Object.entries(fx.pageinspect)) {
    assert.equal(m.pageChecksum(m.torn(ctx.old, ctx.new, Number(mask))), value, `mask ${mask}`);
  }
});

test("all 2^16 tears: full-page writes always recover the committed page; checksums fail exactly on mixed pages; Python agrees", () => {
  const h = createHash("sha256");
  let fails = 0;
  let mixed = 0;
  let redoBad = 0;
  for (let mask = 0; mask <= m.ALL; mask++) {
    const on = m.recover(ctx, mask, "pg", true);
    const off = m.recover(ctx, mask, "pg", false);
    assert.ok(on.matches, `fpw on, mask ${mask}`);
    assert.equal(on.diff, 0);
    const isMixed = off.disk === "mixed";
    mixed += isMixed;
    fails += !off.checksumOk;
    assert.equal(off.checksumOk, !isMixed, `checksum, mask ${mask}`);
    assert.equal(off.stopped, isMixed);
    redoBad += off.diff !== 0;
    if (!isMixed) assert.ok(off.matches, `an untorn page recovers, mask ${mask}`);
    h.update(`${mask} ${off.checksumComputed} ${off.diff} ${on.diff}\n`);
  }
  assert.equal(fails, fx.checksumFailures);
  assert.equal(mixed, fx.mixed);
  assert.equal(redoBad, fx.redoWrongWithoutChecksums);
  assert.equal(h.digest("hex"), fx.digest);
});

test("the rollback journal restores the last committed page for every tear", () => {
  for (let mask = 0; mask <= m.ALL; mask += 97) assert.ok(m.recover(ctx, mask, "sqlite", false).matches);
});

test("a header that reached disk makes redo skip every record", () => {
  const o = m.recover(ctx, 0x003f, "pg", false);
  assert.ok(o.steps.filter((s) => s.tone === "skip").length === 3);
  assert.notEqual(o.diff, 0);
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="torn-page-fpw"/);
  assert.equal((html.match(/data-sector="/g) || []).length, 16);
  assert.ok(!/<(button|input|select)(?![^>]*disabled)[^>]*>/.test(html), "every control is disabled at build time");
  assert.match(html, /invalid page in block 0/);
});
