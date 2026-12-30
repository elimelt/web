import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { IDS, K, LINKED, N, START, listedBy, nearest, rows } from "./model.ts";

const folder = new URL("../../../../../../content/ml/nlp/missing-link-discovery-csls-hubs/", import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, folder), "utf8"));

/** IEEE half precision to a number. */
function half(b: number): number {
  const s = b & 0x8000 ? -1 : 1;
  const e = (b >> 10) & 31;
  const f = b & 1023;
  return e ? s * 2 ** (e - 15) * (1 + f / 1024) : (s * 2 ** -14 * f) / 1024;
}

/** The similarities between the figure's notes, straight from export.py's file. */
function similarities(): number[][] {
  const raw = read("csls-hubs.json");
  const bytes = Buffer.from(raw.upper, "base64");
  const at = raw.ids.map((id: string) => IDS.indexOf(id));
  const S = IDS.map(() => new Array<number>(N).fill(-Infinity));
  let k = 0;
  for (let i = 0; i < raw.n; i++) {
    for (let j = i + 1; j < raw.n; j++, k++) {
      if (at[i] < 0 || at[j] < 0) continue;
      S[at[i]][at[j]] = S[at[j]][at[i]] = half(bytes.readUInt16LE(2 * k));
    }
  }
  return S;
}

const ranked = (row: number[], self: number): number[] => row.map((_, j) => j).filter((j) => j !== self).sort((a, b) => row[b] - row[a] || a - b);

test("the hashed lists are what the similarities give", () => {
  const S = similarities();
  const r = S.map((row, i) => ranked(row, i).slice(0, K).reduce((s, j) => s + row[j], 0) / K);
  const C = S.map((row, i) => row.map((c, j) => 2 * c - r[i] - r[j]));
  for (const [score, M] of [["cosine", S], ["csls", C]] as const) {
    const orders = M.map(ranked);
    for (let i = 0; i < N; i++) {
      const drawn = rows(i, "hashed", score);
      // Sums of floats can break exact ties either way, so compare values.
      drawn.forEach((d, k) => assert.ok(Math.abs(M[i][d.note] - M[i][orders[i][k]]) < 1e-9, `${score} ${IDS[i]} ${k}`));
      drawn.forEach((d) => assert.ok(Math.abs(M[d.note][i] - M[d.note][orders[d.note][d.back - 1]]) < 1e-9));
    }
  }
});

test("a strip marks exactly the notes that list its row", () => {
  for (const vectors of ["hashed", "words", "encoder"] as const) {
    for (const score of ["cosine", "csls"] as const) {
      const by = listedBy(vectors, score);
      assert.equal(by.reduce((s, l) => s + l.length, 0), K * N);
      for (let i = 0; i < N; i += 7) for (const r of rows(i, vectors, score)) assert.ok(r.listedBy.includes(i));
    }
  }
});

test("pointing at a strip names its nearest mark", () => {
  assert.equal(nearest([3, 40, 200], 40.5 / N), 40);
  assert.equal(nearest([3, 40, 200], 0), 3);
  assert.equal(nearest([3, 40, 200], 1), 200);
});

test("the busiest notes are results.json's", () => {
  const results = read("results.json");
  for (const vectors of ["hashed", "words", "encoder"] as const) {
    for (const score of ["cosine", "csls"] as const) {
      const [id, count] = results[`${vectors} ${score}`].busiest[0];
      assert.equal(listedBy(vectors, score)[IDS.indexOf(id)].length, count);
      assert.equal(Math.max(...listedBy(vectors, score).map((l) => l.length)), count);
    }
  }
});

test("what the text says about Quartus", () => {
  const at = (id: string) => IDS.indexOf(id);
  const training = at("ml/training-systems/distributed/memory-of-a-training-step");
  const verilog = at("hardware/digital-design/system-verilog");
  const before = rows(START, "hashed", "cosine");
  assert.deepEqual([before[0].note, before[0].back, before[0].listedBy.length], [training, 25, 112]);
  assert.deepEqual([before[7].note, before[7].listedBy.length, before[7].linked], [verilog, 5, true]);
  const after = rows(START, "hashed", "csls");
  assert.deepEqual([after[0].note, after[1].note], [verilog, training]);
  assert.equal(after[1].listedBy.length, 43);

  const byWords = rows(START, "words", "cosine");
  assert.equal(byWords[0].note, at("reference/cheatsheets/java-spring-boot/running"));
  assert.deepEqual(byWords.slice(1, 4).map((r) => r.linked), [true, true, true]);

  const encoded = rows(START, "encoder", "cosine");
  assert.equal(encoded[0].note, verilog);
  assert.deepEqual([encoded[2].note, encoded[2].linked], [at("hardware/gpu-architecture"), false]);
  assert.ok(encoded.every((r) => r.note !== training && r.note !== byWords[0].note));
});

test("what the text says about the program's own pairs", () => {
  const results = read("results.json");
  const at = read("csls-hubs.json").ids.map((id: string) => IDS.indexOf(id));
  const linked = (a: number, b: number) => a >= 0 && b >= 0 && LINKED[a].includes(b);
  const proposed = read("proposed.json").filter(([a, b]: [number, number]) => linked(at[a], at[b]));
  const without = results["without the program's pairs"];
  assert.deepEqual([proposed.length, without.pairs_left_out], [73, 73]);
  assert.deepEqual([results.differences["words over encoder"].points, without["words over encoder"].points], [3.1, 3.9]);

  // Linked pairs that a third note joins as well.
  let near = 0;
  LINKED.forEach((of, a) => of.forEach((b) => (near += Number(a < b && of.some((c) => c !== b && LINKED[c].includes(b))))));
  assert.equal(near, results.linked_pairs_sharing_a_neighbour);
  assert.equal(Math.round((100 * near) / results.linked_pairs), 79);
});
