import assert from "node:assert/strict";
import { test } from "node:test";
import { ASKED, BOOKS, KEYS, MACHINES, SESSIONS, answer, machineOf, shuffle } from "./model.ts";
import { verdictHtml } from "./render.ts";

/** Every way to fill four sessions, thinned to about 13,000 by a step that is prime. */
function* fillings() {
  for (let n = 0; n < 1 << 20; n += 79) yield Array.from({ length: 4 }, (_, s) => BOOKS.map((_, b) => ((n >> (s * 5 + b)) & 1) === 1));
}

test("pair and row groups answer what counting sessions answers", () => {
  for (const sessions of fillings()) {
    const together = sessions.filter((s) => s[ASKED[0]] && s[ASKED[1]]).length;
    for (const key of ["pair", "row"] as const) assert.equal(answer(key, shuffle(key, sessions)), together);
  }
});

test("a session group and a book group cannot answer: equal values, different answers", () => {
  // Two worlds with the same group for each asked book taken alone, yet other counts.
  const world = (rows: string[]) => rows.map((r) => [...r].map((c) => c === "1"));
  const [together, apart] = [world(["11000", "00000"]), world(["10000", "01000"])];
  const group = (w: boolean[][], name: string) => shuffle("book", w).machines.flat().find((g) => g.key === name);
  assert.deepEqual(group(together, "1984"), group(apart, "1984"));
  assert.notEqual(together.filter((s) => s[0] && s[1]).length, apart.filter((s) => s[0] && s[1]).length);
});

test("record counts follow from session sizes, and a key has one machine", () => {
  for (const sessions of fillings()) {
    const sizes = sessions.map((s) => s.filter(Boolean).length);
    const sum = (f: (n: number) => number) => sizes.reduce((t, n) => t + f(n), 0);
    assert.equal(shuffle("pair", sessions).records, sum((n) => (n * (n - 1)) / 2));
    assert.equal(shuffle("book", sessions).records, sum((n) => n));
    assert.equal(shuffle("row", sessions).records, sum((n) => (n > 1 ? n : 0)));
  }
  for (const key of KEYS) {
    const { machines } = shuffle(key, SESSIONS);
    assert.equal(machines.length, MACHINES);
    machines.forEach((groups, m) => groups.forEach((g) => assert.equal(machineOf(g.key), m)));
  }
});

test("keys go where Java 21 sends them", () => {
  // (key.hashCode() & Integer.MAX_VALUE) % 3, printed by a Java program.
  const java: Record<string, number> = { "session 1": 1, "session 2": 2, "session 3": 0, "session 4": 1, "1984": 1, "Animal Farm": 2, "Catcher": 1, "Gatsby": 0, "Lord of the Flies": 2, "1984 + Animal Farm": 0, "1984 + Catcher": 1, "1984 + Gatsby": 1, "1984 + Lord of the Flies": 0, "Animal Farm + Catcher": 2, "Animal Farm + Gatsby": 1, "Animal Farm + Lord of the Flies": 1, "Catcher + Gatsby": 0, "Catcher + Lord of the Flies": 1, "Gatsby + Lord of the Flies": 0 };
  for (const [key, machine] of Object.entries(java)) assert.equal(machineOf(key), machine, key);
});

test("the text's numbers", () => {
  assert.equal(shuffle("pair", SESSIONS).records, 13);
  assert.equal(shuffle("book", SESSIONS).records, 12);
  assert.equal(answer("pair", shuffle("pair", SESSIONS)), 2);
});

test("the line under the figure never claims a group that isn't there", () => {
  const none = SESSIONS.map((s) => s.map(() => false));
  for (const key of KEYS) assert.doesNotMatch(verdictHtml(key, none), /One group|Each group|has every/);
  assert.match(verdictHtml("book", SESSIONS), /No group has both lists/);
});
