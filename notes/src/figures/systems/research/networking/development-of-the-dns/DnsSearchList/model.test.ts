import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MACHINES, candidates, isAddress, lookup, refusal } from "./model.ts";
import { askedHtml } from "./render.ts";

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../../content/systems/research/networking/development-of-the-dns-experiments/${name}`, import.meta.url), "utf8"));

test("glibc asked for the same names in the same order, with the same answers", () => {
  const { lookups } = read("search_hits.json");
  assert.equal(lookups.length, 28);
  for (const l of lookups) {
    const ours = lookup(l.name, MACHINES[l.machine]).flatMap((a) => ["A", "AAAA"].map((t) => `${a.name}${a.suffix} ${t} ${a.yes ? "yes" : "no"}`));
    assert.deepEqual(ours, l.asked, `${l.machine} ${l.name}`);
  }
});

test("and in the older recording, where every name failed", () => {
  const search: Record<string, string[]> = { none: [], one: ["corp.example.com"], k8s: MACHINES.pod.search };
  for (const c of read("search_list.json").cases.filter((c: { family: string }) => c.family === "unspec"))
    assert.deepEqual(candidates(c.name, { search: search[c.search], ndots: c.ndots }).flatMap(([n, s]) => ["A", "AAAA"].map((t) => `${n}${s} ${t}`)), c.sequence);
});

test("what never becomes a question", () => {
  for (const a of ["10.0.0.1", "127.1", "0x7f.1", "1", "4294967295"]) assert.ok(isAddress(a), a);
  for (const a of ["300.1.1.1", "1.2.3.4.5", "10.0.0.1.", "08.1", "4294967296", "a.1"]) assert.ok(!isAddress(a), a);
  for (const bad of ["", "a..b", ".", "-a", "a b", "<b>", "localhost", "x".repeat(61)]) assert.ok(refusal(bad), bad);
  for (const ok of ["api", "api.", "_dns.example.com", "a-b.c"]) assert.equal(refusal(ok), null, ok);
});

test("the sentences beside the figure", () => {
  assert.match(askedHtml("www.example.com", "pod"), /8 queries, 6 of them/);
  assert.match(askedHtml("www.example.com.", "pod"), /2 queries, none/);
  assert.match(askedHtml("api", "pod"), /2 queries, none/);
  assert.match(askedHtml("www.example.com", "laptop"), /2 queries, none/);
  assert.match(askedHtml("printr", "pod"), /8 queries, all/);
});
