// Checks the comparator and TreeSet model against OpenJDK 21: CardSets.java
// beside the collections note ran HashSet, TreeSet and List.sort on 200
// random card sequences and comparator chains and recorded the results in
// fixtures.json. Also checks by brute force that the TreeSet's size is the
// number of classes the comparator induces, and that render() is the
// finished figure with its controls disabled.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/comparator-treeset/model.ts");
const r = await load("components/comparator-treeset/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(
  readFileSync(path.join(here, "../../../../content/software/java/collections-and-records-comparator-treeset/fixtures.json"), "utf8"),
);
const card = ([suit, rank]) => ({ suit, rank });
const pairs = (cs) => cs.map((c) => [c.suit, c.rank]);

test("the fixtures exercise every chain length and lost cards", () => {
  assert.equal(fixtures.length, 200);
  for (const len of [0, 1, 2]) assert.ok(fixtures.some((f) => f.chain.length === len), `chain length ${len}`);
  assert.ok(fixtures.some((f) => f.tree.length < f.hashSize), "some TreeSet smaller than the HashSet");
  assert.ok(fixtures.some((f) => f.treeContains && !f.hashContains), "some false positive contains");
});

test("HashSet, TreeSet and List.sort match OpenJDK 21 on every fixture", () => {
  for (const f of fixtures) {
    const seq = f.seq.map(card);
    const t = m.treeSet(f.chain, seq);
    assert.deepEqual(pairs(t.kept), f.tree, JSON.stringify(f.chain));
    assert.deepEqual(t.added, f.treeAdded);
    assert.equal(m.hashSet(seq).length, f.hashSize);
    assert.deepEqual(pairs(m.sortedList(f.chain, seq)), f.sorted, "stable sort");
    const probe = card(f.probe);
    assert.equal(m.treeContains(f.chain, t.kept, probe), f.treeContains);
    assert.equal(m.hashSet(seq).some((c) => m.sameCard(c, probe)), f.hashContains);
  }
});

const ALL_CHAINS = [[]];
for (const a of ["rank", "suit"])
  for (const ra of [false, true]) {
    ALL_CHAINS.push([{ key: a, reversed: ra }]);
    const b = a === "rank" ? "suit" : "rank";
    for (const rb of [false, true]) ALL_CHAINS.push([{ key: a, reversed: ra }, { key: b, reversed: rb }]);
  }

test("TreeSet size equals the number of comparator classes (brute force), and consistency is decided right", () => {
  let seed = 3;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let k = 0; k < 300; k++) {
    const seq = Array.from({ length: Math.floor(rnd() * 20) }, () => ({ suit: Math.floor(rnd() * 4), rank: 1 + Math.floor(rnd() * 5) }));
    for (const chain of ALL_CHAINS) {
      // Classes by brute force: union cards whose comparison is 0.
      const reps = [];
      for (const c of seq) if (!reps.some((x) => m.compare(chain, x, c) === 0)) reps.push(c);
      assert.equal(m.treeSet(chain, seq).kept.length, reps.length);
      assert.equal(m.classCount(chain, seq), reps.length);
    }
  }
  for (const chain of ALL_CHAINS) assert.equal(m.inconsistentPair(chain) === null, chain.length === 2, JSON.stringify(chain));
});

test("the Java source shown for each chain orders cards like the chain", () => {
  // Interpret the generated source with a tiny evaluator of the five forms it uses.
  const keyOf = (ref) => (ref === "Card::rank" ? (c) => c.rank : (c) => c.suit);
  for (const chain of ALL_CHAINS) {
    const src = m.javaExpr(chain).replace(/\s+/g, "");
    if (!chain.length) {
      assert.equal(src, "(a,b)->0");
      continue;
    }
    const cmps = [];
    const re = /(?:Comparator\.comparing(?:Int)?\((Card::\w+)\)(\.reversed\(\))?)|(?:\.thenComparing(?:Int)?\((?:Comparator\.comparingInt\((Card::\w+)\)\.reversed\(\)|(Card::\w+)(,Comparator\.reverseOrder\(\))?)\))/g;
    let mt;
    while ((mt = re.exec(src))) {
      const ref = mt[1] ?? mt[3] ?? mt[4];
      const rev = !!(mt[2] || mt[3] || mt[5]);
      const f = keyOf(ref);
      cmps.push((a, b) => (rev ? -1 : 1) * Math.sign(f(a) - f(b)));
    }
    assert.equal(cmps.length, chain.length, src);
    for (const a of m.DECK)
      for (const b of m.DECK.slice(0, 20)) {
        const want = cmps.reduce((acc, c) => acc || c(a, b), 0) + 0;
        assert.equal(m.compare(chain, a, b), want, src);
      }
  }
});

test("chain edits keep keys distinct", () => {
  let c = m.START_CHAIN;
  c = m.addKey(c, "rank");
  assert.equal(c.length, 1);
  c = m.addKey(c, "suit");
  assert.deepEqual(c.map((k) => k.key), ["rank", "suit"]);
  assert.deepEqual(m.swapKeys(c).map((k) => k.key), ["suit", "rank"]);
  assert.equal(m.toggleKey(c, 1)[1].reversed, true);
  assert.deepEqual(m.removeKey(c, 0).map((k) => k.key), ["suit"]);
});

test("render is the finished figure with every control disabled", () => {
  const html = r.render();
  assert.match(html, /<figure class="comparator-treeset">/);
  assert.match(html, /data-consistent="false"/);
  assert.match(html, /TreeSet<\/code> <span class="comparator-treeset-size">size 5</);
  assert.match(html, /HashSet<\/code> <span class="comparator-treeset-size">size 7</);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "every button starts disabled");
});
