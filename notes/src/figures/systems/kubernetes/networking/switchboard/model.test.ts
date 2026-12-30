import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CLIENTS, MAX_PODS, add, averageRoll, list, load, opening, random, reconnect, remove, replace, start, thresholds, throwDice, type State } from "./model.ts";

const RAW = new URL("../../../../../../content/systems/kubernetes/networking-experiments/raw/demo-iptables-nat.txt", import.meta.url);
const FOUR = [1, 3, 2, 1, 1, 3, 2, 2, 3, 1, 2, 3];
const listed = (s: State) => s.pods.filter((p) => p.listed).map((p) => p.id);

test("the thresholds are the ones in kube-proxy's captured rules", () => {
  const lines = readFileSync(RAW, "utf8").split("\n");
  const chains = new Map<string, number[]>();
  for (const l of lines) {
    const m = l.match(/^-A (KUBE-SVC-\S+) .*?(?:--probability (\S+) )?-j KUBE-SEP/);
    if (m) chains.set(m[1], [...(chains.get(m[1]) ?? []), m[2] ? Number(m[2]) : 1]);
  }
  assert.equal(chains.size, 8);
  for (const printed of chains.values()) {
    thresholds(printed.length).forEach((t, i) => assert.ok(Math.abs(t / 2 ** 31 - printed[i]) < 1e-11, `${printed}`));
  }
});

test("the cascade gives every pod the same share", () => {
  for (let n = 1; n <= MAX_PODS; n++) {
    let left = 1;
    for (const t of thresholds(n)) {
      assert.ok(Math.abs((left * t) / 2 ** 31 - 1 / n) < 1e-8);
      left *= 1 - t / 2 ** 31;
    }
  }
  const rnd = random(7);
  const seen = [0, 0, 0, 0, 0];
  for (let i = 0; i < 50_000; i++) seen[throwDice(5, rnd)]++;
  for (const k of seen) assert.ok(Math.abs(k - 10_000) < 400, `${seen}`);
});

// The same rules in the smallest form there is: a map from connection to pod that only a new connection may write.
test("a long random run agrees with a plain map", () => {
  const pick = random(3);
  const a = random(11);
  const b = random(11); // the same dice, thrown by the reference
  const cascade = (ends: number[]): number | null => {
    for (let i = 0; i < ends.length - 1; i++) if ((b() & 0x7fffffff) < Math.round(2 ** 31 / (ends.length - i))) return ends[i];
    return ends.at(-1) ?? null;
  };
  let s = opening();
  const table = new Map(s.conns.map((p, c) => [c, p]));
  let rules = [1, 3];
  let up = [1, 2, 3];
  let next = 4;
  const fill = () => [...table].forEach(([c, p]) => p === null && table.set(c, cascade(rules)));
  for (let i = 0; i < 5000; i++) {
    const id = up[pick() % up.length];
    const what = pick() % 6;
    if (what === 0) {
      s = add(s, a);
      if (up.length < MAX_PODS) (up.push(next), rules.push(next++), fill());
    } else if (what === 1) {
      s = list(s, id, false, a);
      rules = rules.filter((x) => x !== id);
      fill();
    } else if (what === 2) {
      s = list(s, id, true, a);
      rules = up.filter((x) => x === id || rules.includes(x));
      fill();
    } else if (what === 3 || what === 4) {
      const fresh = next++;
      const swap = (l: number[]) => l.map((x) => (x === id ? fresh : x));
      const live = up.map((x) => (x === id ? fresh : x));
      const all = live.filter((x) => x === fresh || rules.includes(x));
      const hit = [...table].filter(([, p]) => p === id).map(([c]) => c);
      if (what === 3) {
        s = remove(s, id, a);
        rules = rules.filter((x) => x !== id);
        for (const c of hit) table.set(c, cascade(rules));
        rules = all;
        fill();
      } else {
        s = replace(s, id, a);
        rules = all;
        for (const c of hit) table.set(c, cascade(rules));
      }
      up = swap(up);
    } else {
      s = reconnect(s, a);
      for (const c of table.keys()) table.set(c, cascade(rules));
    }
    assert.deepEqual(s.conns, [...table.values()], `step ${i}, action ${what}`);
    assert.deepEqual(listed(s), rules);
    assert.equal(s.pods.reduce((n, p) => n + load(s, p.id), 0) + s.conns.filter((c) => c === null).length, CLIENTS);
  }
});

test("scaling moves nothing", () => {
  const s = add(add(add(start(3, FOUR), random(1)), random(1)), random(1));
  assert.deepEqual([s.conns, s.moved, listed(s)], [FOUR, [], [1, 2, 3, 4, 5, 6]]);
});

/** Expected share of each new pod, in starting order, after n pods are replaced one at a time. */
function shares(n: number): number[] {
  let old = Array.from({ length: n }, () => 1 / n);
  let fresh: number[] = [];
  while (old.length) {
    const [gone, ...rest] = old;
    const each = gone / (rest.length + fresh.length + 1);
    old = rest.map((x) => x + each);
    fresh = [...fresh.map((x) => x + each), each];
  }
  return fresh;
}

test("the text's numbers: a rolling update and a full reconnect", () => {
  assert.deepEqual(shares(3).map((x) => Math.round(x * 100)), [46, 35, 20]);
  assert.deepEqual([shares(10)[0], shares(10)[9]].map((x) => Math.round(x * 1000) / 10), [15.9, 2.4]);

  const rnd = random(5);
  const sum = [0, 0, 0];
  let busiest = 0;
  const runs = 20_000;
  for (let r = 0; r < runs; r++) {
    let s = start(3, FOUR);
    for (const id of [1, 2, 3]) s = replace(s, id, rnd);
    [4, 5, 6].forEach((id, i) => (sum[i] += load(s, id) / CLIENTS / runs));
    const t = reconnect(start(6, FOUR), rnd);
    busiest += Math.max(...t.pods.map((p) => load(t, p.id))) / runs;
  }
  sum.forEach((x, i) => assert.ok(Math.abs(x - shares(3)[i]) < 0.005, `${sum}`));
  averageRoll(start(3, FOUR), rnd).forEach((x, i) => assert.ok(Math.abs(x / CLIENTS - shares(3)[i]) < 0.01, `${x}`));
  assert.ok(Math.abs(busiest - 3.929) < 0.03, `${busiest}`); // 3.9292 by summing over every way to split 12 among 6
});
