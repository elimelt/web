import assert from "node:assert/strict";
import { test } from "node:test";
import { corpus, listed, resolve } from "./corpus.ts";
import { notesMap } from "./map.ts";
import { area, nearby } from "./nearby.ts";
import { beside, folders, inside, linksOf, tags, tree, type Branch } from "./site.ts";

const notes = listed().filter((n) => n.slug && !n.slug.endsWith("/")).map((n) => `/${n.slug}`);
const leaves = (list: Branch[]): string[] => list.flatMap((b) => (b.folder ? leaves(b.children) : [b.url]));

test("the tree holds every note once", () => {
  assert.deepEqual(leaves(tree()).sort(), [...notes].sort());
});

test("no list, map or listed note leads to a hidden one, and its own folder still does", () => {
  const hidden = new Set(corpus().notes.filter((n) => n.hidden).map((n) => `/${n.slug}`));
  const all = (list: Branch[]): string[] => list.flatMap((b) => [b.url, ...all(b.children)]);
  const lists = [...all(tree()), ...notesMap().places.map((p) => p.url), ...[...tags().values()].flat().map((n) => `/${n.slug}`), ...listed().flatMap((n) => linksOf(n, resolve))];
  assert.deepEqual(lists.filter((u) => hidden.has(u)), []);
  for (const u of hidden) assert.ok(folders().some((f) => inside(f).notes.some((n) => n.url === u)), u);
});

test("next and previous undo each other", () => {
  for (const url of notes) {
    const { after } = beside(url);
    if (after) assert.equal(beside(after.url).before?.url, url);
  }
});

test("the map holds every note once, apart from the others", () => {
  const { places, links, width, height } = notesMap();
  assert.deepEqual(places.map((p) => p.url).sort(), [...notes].sort());
  for (const [i, p] of places.entries()) {
    assert.ok(p.x > 0 && p.y > 0 && p.x < width && p.y < height, p.url);
    for (const q of places.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > p.r + q.r, `${p.url} covers ${q.url}`);
  }
  for (const [a, b] of links) assert.ok(places[a] && places[b] && a !== b);
});

test("every region has a border and a name of its own", () => {
  const { regions } = notesMap();
  for (const r of regions) assert.ok(r.shape.length, r.name);
  assert.equal(new Set(regions.map((r) => r.name)).size, regions.length);
});

test("a note's small graph counts what the map links it with", () => {
  const { places, links } = notesMap();
  for (const [i, p] of places.entries()) {
    const linked = new Set(links.filter((l) => l.includes(i)).map(([a, b]) => (a === i ? b : a)));
    const near = nearby(p.url)!;
    assert.equal(near.count, linked.size, p.url);
    assert.ok(!near.svg.includes("NaN"));
  }
  assert.equal(area("/")!.count, places.length);
});
