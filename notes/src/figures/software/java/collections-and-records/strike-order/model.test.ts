import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compare, contains, hashSet, sorted, treeSet, type Card, type Key } from "./model.ts";
import { HAND, PROBE, lines, results, start } from "./render.ts";

const DIR = new URL("../../../../../../content/software/java/", import.meta.url);
const read = (f: string): string => readFileSync(new URL(f, DIR), "utf8");
const RANK: Key[] = [{ key: "rank" }];
const BOTH: Key[] = [...RANK, { key: "suit" }];
const text = (cs: Card[]): string => cs.map((c) => `${c.rank}${"HDCS"[c.suit]}`).join(" ");

test("agrees with OpenJDK 21 on 200 recorded hands and orders", () => {
  type Pair = [number, number];
  const cases = JSON.parse(read("collections-and-records-comparator-treeset/fixtures.json")) as {
    chain: Key[]; seq: Pair[]; hashSize: number; tree: Pair[]; treeAdded: boolean[]; sorted: Pair[]; probe: Pair; treeContains: boolean;
  }[];
  const card = ([suit, rank]: Pair): Card => ({ suit, rank });
  assert.equal(cases.length, 200);
  for (const c of cases) {
    const hand = c.seq.map(card);
    const tree = treeSet(c.chain, hand);
    assert.equal(hashSet(hand).length, c.hashSize);
    assert.deepEqual(tree.kept, c.tree.map(card));
    assert.deepEqual(tree.added, c.treeAdded);
    assert.deepEqual(sorted(c.chain, hand), c.sorted.map(card));
    assert.equal(contains(c.chain, tree.kept, card(c.probe)), c.treeContains);
  }
});

test("the figure's hand gives what Order.java printed", () => {
  const report = (name: string, keys: Key[]) => {
    const tree = treeSet(keys, HAND);
    return `${name}\n  hash size ${hashSet(HAND).length}\n  tree ${text(tree.kept)}\n  sorted ${text(sorted(keys, HAND))}\n  contains ${contains(keys, tree.kept, PROBE)}\n`;
  };
  assert.equal(report("rank, suit", BOTH) + report("rank", RANK), read("collections-and-records-experiments/order-output.txt"));
});

test("the program shown is the one in Order.java, whole and struck", () => {
  const java = read("collections-and-records-experiments/Order.java").replace(/\s+/g, "");
  const shown = (s = start()) => lines(s).map((l) => (l.struck ? "" : l.text) + (l.tail ?? "")).join("").replace(/\s+/g, "");
  assert.ok(java.includes(shown()));
  assert.ok(java.includes(shown({ ...start(), suit: false })));
});

test("commas follow the cards that are left", () => {
  const code = (struck: boolean[]) => lines({ struck, suit: true }).slice(0, 5).map((l) => (l.struck ? "" : l.text.trim()) + (l.tail ?? "")).join("");
  assert.equal(code([false, true, false, true]), "var hand = List.of(new Card(SPADES, 2),new Card(CLUBS, 9));");
  assert.equal(code([true, true, true, true]), "var hand = List.<Card>of();");
  assert.match(results({ struck: [true, true, true, true], suit: true }), /empty/);
});

test("with rank alone, the card that comes first keeps the place", () => {
  assert.deepEqual(treeSet(RANK, HAND).refused, [{ card: HAND[1], by: HAND[0] }]);
  assert.equal(text(treeSet(RANK, HAND.slice(1)).kept), "2H 9C");
  assert.equal(compare(RANK, HAND[0], HAND[1]), 0);
});

test("the page prints what the Java programs printed", () => {
  const out = read("collections-and-records-experiments/cards-output.txt");
  for (const line of [
    "asList shows the ace: true", "unmodifiableList shows the ace: true", "List.of shows the ace: false", "copyOf shows the ace: false",
    "Loose found after its list grew: false", "Hand found after the caller's list grew: true", "remove: false", "List.of(cards) found after cards grew: false",
    "tree {2 of hearts} equals hash {2 of spades}: true", "and the other way round: false",
  ]) assert.ok(out.includes(line), line);
});

test("every listing on the page is in a program that runs", () => {
  const bare = (t: string): string => t.replace(/\/\/.*$/gm, "").replace(/\s+/g, "");
  const programs = ["Cards.java", "OldCard.java"].map((f) => bare(read(`collections-and-records-experiments/${f}`)));
  const blocks = [...read("collections-and-records.mdx").matchAll(/```java\n([\s\S]*?)```/g)].flatMap((m) => m[1].split("\n\nvar cards = new"));
  assert.ok(blocks.length >= 6);
  for (const b of blocks) {
    // The end of the old class is followed by its test in the file.
    const code = bare(b).replace(/^=/, "").replace(/\}\}$/, "}");
    assert.ok(programs.some((p) => p.includes(code)), b);
  }
});
