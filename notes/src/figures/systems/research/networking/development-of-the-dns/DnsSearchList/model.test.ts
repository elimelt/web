import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EXISTS, MACHINES, answer, candidates, isAddress, lookup, refusal } from "./model.ts";
import { askedHtml } from "./render.ts";

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../../content/systems/research/networking/development-of-the-dns-experiments/${name}`, import.meta.url), "utf8"));

test("glibc asked for the same names in the same order, with the same answers", () => {
  const { lookups } = read("search_hits.json");
  assert.equal(lookups.length, 28);
  for (const l of lookups) {
    // The recording's name server knew the same five names on both machines, and no others.
    const recorded = (full: string) => (EXISTS.includes(full.toLowerCase()) ? "yes" : "no");
    const ours = lookup(l.name, l.machine, recorded).flatMap((a) => ["A", "AAAA"].map((t) => `${a.name}${a.suffix} ${t} ${a.answer}`));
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

test("each machine sees its own inside names only", () => {
  assert.equal(answer("api.default.svc.cluster.local.", "pod"), "yes");
  assert.equal(answer("api.default.svc.cluster.local.", "laptop"), "no");
  assert.equal(answer("wiki.corp.example.com.", "laptop"), "yes");
  assert.equal(answer("wiki.corp.example.com.", "pod"), "no");
  for (const m of ["pod", "laptop"]) assert.equal(answer("www.example.com.", m), "yes");
});

test("a name that the figure doesn't know is not called missing", () => {
  assert.match(askedHtml("google.com", "pod"), /yes, if it exists/);
  assert.match(askedHtml("google.com", "pod"), /8 queries, 6 of them/);
  assert.match(askedHtml("google.com", "laptop"), /2 queries, none/);
});

test("the last label keeps its dot", () => {
  assert.ok(askedHtml("www.example.com", "pod").includes('<span class="ds-end">local.</span>'));
});

test("the sentences beside the figure", () => {
  assert.match(askedHtml("www.example.com", "pod"), /8 queries, 6 of them/);
  assert.match(askedHtml("www.example.com.", "pod"), /2 queries, none/);
  assert.match(askedHtml("api", "pod"), /2 queries, none/);
  assert.match(askedHtml("www.example.com", "laptop"), /2 queries, none/);
  assert.match(askedHtml("wiki", "laptop"), /2 queries, none/);
  assert.match(askedHtml("printr", "laptop"), /4 queries, all/);
  assert.match(askedHtml("printr", "pod"), /8 queries, all/);
});
