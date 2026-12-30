// What embeddings of six numbers say about the pair nobody was shown, when they have to
// remember four exceptions placed at random. Run: node unseen_pair.ts
import { MOST, N, UNSEEN, data, embed, same } from "../../../../src/figures/ml/recommender-systems/wide-and-deep/teach-exception/model.ts";
import type { Cell } from "../../../../src/figures/ml/recommender-systems/wide-and-deep/teach-exception/model.ts";

let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const answers: number[] = [];
while (answers.length < 1000) {
  const four: Cell[] = [];
  while (four.length < MOST) {
    const cell: Cell = [Math.floor(random() * N), Math.floor(random() * N)];
    if (!same(cell, UNSEEN) && !four.some((e) => same(e, cell))) four.push(cell);
  }
  answers.push(embed(data(four), 6)[UNSEEN[0]][UNSEEN[1]]);
}
answers.sort((a, b) => a - b);
console.log("true score 1.13; quantiles of the answer:");
for (const q of [0, 0.05, 0.1, 0.25, 0.5, 0.75, 1]) console.log(`${q * 100}%: ${answers[Math.round(q * (answers.length - 1))].toFixed(2)}`);
console.log("within 0.1 of the truth:", answers.filter((x) => Math.abs(x - 1.13) < 0.1).length / answers.length);
