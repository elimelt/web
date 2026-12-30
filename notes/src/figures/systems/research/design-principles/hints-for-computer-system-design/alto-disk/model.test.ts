import assert from "node:assert/strict";
import { test } from "node:test";
import { DISK, PAGES, SCRIBBLED, parse, read, scan, start, trueMap, type Sector } from "./model.ts";
import { arrowPath, readout, render, spot } from "./render.ts";

const WHOLE = "Be wary then; best safety lies in fear.";
const text = (pages: { data: string | null }[]) => pages.map((p) => p.data ?? "").join("");

/** Every map of `pages` arrows onto `n` sectors. */
function* maps(n: number, pages: number): Generator<number[]> {
  for (let k = 0; k < n ** pages; k++) yield Array.from({ length: pages }, (_, i) => Math.floor(k / n ** i) % n);
}

test("file A reads back whole for all 248,832 maps, for 5 sectors or 17", () => {
  const right = trueMap().join();
  let seen = 0;
  for (const map of maps(DISK.length, PAGES)) {
    const r = read({ map, smudged: new Set(), check: true });
    if (text(r.pages) !== WHOLE) assert.fail(map.join());
    if (r.followed + r.scanned !== (map.join() === right ? 5 : 17)) assert.fail(map.join());
    seen++;
  }
  assert.equal(seen, 248832);
});

test("on small disks, a page is lost exactly when its label is", () => {
  const disk: Sector[] = ["B1", "A2", "free", "A1", "A3"].map((label) => ({ label, data: `<${label}>` }));
  for (let bits = 0; bits < 32; bits++) {
    const smudged = new Set([0, 1, 2, 3, 4].filter((i) => bits & (1 << i)));
    for (const map of maps(5, 3)) {
      const r = read({ map, smudged, check: true }, disk);
      ["A1", "A2", "A3"].forEach((label, i) => {
        const legible = disk.some((s, j) => s.label === label && !smudged.has(j));
        assert.equal(r.pages[i].data, legible ? `<${label}>` : null);
      });
      const believed = map.every((s, i) => disk[s].label === `A${i + 1}` && !smudged.has(s));
      assert.equal(r.followed + r.scanned, believed ? 3 : 8);
    }
  }
});

test("without the check, the map decides what comes back", () => {
  assert.equal(text(read(parse("trusting")).pages), "Be wary then; best safet thoughtn fear.");
  assert.equal(text(read(parse("lucky")).pages), WHOLE);
  for (const map of maps(5, 3)) {
    const r = read({ map, smudged: new Set(), check: false });
    assert.deepEqual(r.pages.map((p) => p.data), map.map((s) => DISK[s].data));
    assert.equal(r.scanned, 0);
  }
});

test("the states the text asks for", () => {
  assert.equal(new Set(SCRIBBLED).size, 5);
  assert.ok(SCRIBBLED.every((s, i) => s !== trueMap()[i]));
  assert.equal(read(start()).pages.filter((p) => p.how === "scan").length, 1);
  assert.deepEqual(read(parse("label")).pages.map((p) => p.how), ["map", "map", "lost", "map", "map"]);
  assert.deepEqual(scan(DISK, new Set([5]), "A", 5), [0, 2, null, 7, 10]);
  assert.match(render(), /12 for a scan of the whole disk/);
  assert.match(readout(read(parse("lucky"))), /5 sectors/);
});

test("arrows keep clear of the middle and end at their sector", () => {
  for (let page = 0; page < PAGES; page++) {
    for (let s = 0; s < 12; s++) {
      const points = [...arrowPath(page, s, 0).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      for (const [x, y] of points) assert.ok(Math.hypot(x, y) > 55);
      const [x, y] = points.at(-1)!;
      const [sx, sy] = spot(s, Math.hypot(x, y));
      assert.ok(Math.hypot(x - sx, y - sy) < 0.2);
    }
  }
});
