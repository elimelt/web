import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bounds, falling, guess, histogram, next, over, reveal, score, start } from "./model.ts";
import { SENTENCES, lineHtml, render, scoreHtml } from "./render.ts";

const record = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/networks/0-foundation/information-theory-experiments/guessing.json", import.meta.url), "utf8"));

// A small generator with a seed, so a failure can be repeated.
const random = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

test("the figure plays the recorded sentences", () => {
  assert.deepEqual(SENTENCES, record.sentences.map((s: { given: string; hidden: string; guesses: number[] }) => ({ given: s.given, hidden: s.hidden, program: s.guesses })));
});

test("Shannon's own numbers: his column for two letters gives his bounds, 2.50 and 3.42", () => {
  const column = [29.2, 14.8, 10, 8.6, 7.1, 5.5, 4.5, 3.6, 3, 2.6, 2.2, 1.9, 1.5, 1.2, 1, 0.9, 0.7, 0.5, 0.4, 0.3, 0.2, 0.1, 0.1, 0, 0, 0, 0];
  const [low, high] = bounds(column);
  assert.ok(Math.abs(low - 2.5) < 0.02 && Math.abs(high - 3.42) < 0.02, `${low} ${high}`);
});

test("the text's bounds for the program over the four sentences, 1.2 and 2.1", () => {
  assert.deepEqual(bounds(histogram(SENTENCES.flatMap((s) => s.program))).map((x) => x.toFixed(1)), ["1.2", "2.1"]);
});

test("a source of known entropy lies between the bounds its ideal player gets", () => {
  const next = random(1951);
  for (let run = 0; run < 300; run++) {
    // Some contexts, each with its own distribution over the 27 symbols.
    const q = Array<number>(27).fill(0);
    const contexts = 1 + Math.floor(next() * 6);
    let entropy = 0;
    for (let c = 0; c < contexts; c++) {
      const w = Array.from({ length: 27 }, () => next() ** (1 + 8 * next()));
      const sum = w.reduce((a, b) => a + b, 0);
      const p = w.map((x) => x / sum).sort((a, b) => b - a);
      p.forEach((x, i) => {
        q[i] += x / contexts;
        entropy += (x / contexts) * Math.log2(1 / x);
      });
    }
    const [low, high] = bounds(q);
    assert.ok(low <= entropy + 1e-9 && entropy <= high + 1e-9, `${low} ${entropy} ${high}`);
  }
});

test("the program's cost on a book it hasn't read lies between its bounds", () => {
  const [low, high] = bounds(record.held_out.guess_counts);
  assert.ok(low < record.held_out.player && record.held_out.player < high);
});

test("any game gives a lower bound no higher than the upper one", () => {
  const next = random(7);
  for (let run = 0; run < 500; run++) {
    const counts = Array.from({ length: 10 + Math.floor(next() * 40) }, () => 1 + Math.floor(next() * 27));
    const h = histogram(counts), q = falling(h), [low, high] = bounds(h);
    assert.ok(q.every((x, i) => i === 0 || x <= q[i - 1] + 1e-12));
    assert.ok(Math.abs(q.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    assert.ok(low >= -1e-9 && low <= high + 1e-9);
  }
  assert.deepEqual(bounds(histogram(Array(30).fill(1))), [0, 0]);
});

test("playing: wrong letters cost a guess, repeats and other keys don't", () => {
  let g = start();
  const answer = SENTENCES[0].hidden;
  let r: string;
  [g, r] = guess(g, SENTENCES, "z");
  assert.equal(r, "wrong");
  for (const x of ["z", "7", "", "ab"]) assert.equal(guess(g, SENTENCES, x)[1], "ignored");
  [g, r] = guess(g, SENTENCES, answer[0]);
  assert.equal(r, "right");
  assert.deepEqual(g.counts, [[2]]);
  for (const x of answer.slice(1)) [g] = guess(g, SENTENCES, x);
  assert.ok(over(g, SENTENCES));
  assert.equal(score(g, SENTENCES).you.guesses, answer.length + 1);
  assert.equal(guess(g, SENTENCES, "a")[1], "ignored");
});

test("a shown sentence isn't scored, and the page never prints what is still hidden", () => {
  let g = reveal(start(), SENTENCES);
  assert.equal(score(g, SENTENCES).you.letters, 0);
  // The program's numbers are there all the same, for a reader who doesn't play.
  const { program } = score(g, SENTENCES);
  assert.equal(program.letters, SENTENCES[0].hidden.length);
  assert.deepEqual(program.bounds!.map((x) => x.toFixed(1)), ["1.0", "1.8"]);
  assert.match(scoreHtml(g), /1\.0 to 1\.8/);
  for (let i = 1; i < SENTENCES.length; i++) g = next(g, SENTENCES);
  assert.equal(g.sentence, 3);
  assert.deepEqual(next(g, SENTENCES), start());
  const cells = lineHtml(start()).match(/<b>/g)!.length;
  assert.equal(cells, SENTENCES[0].given.length + 1);
});

test("the figure opens on the first sentence shown whole, with the program's estimate", () => {
  const html = render();
  assert.equal(html.split("ig-room")[0].match(/class="ig-program"/g)!.length, SENTENCES[0].program.length);
  assert.match(html, /1\.0 to 1\.8/);
  assert.match(html, /data-part="keys" hidden/);
});

test("room is kept for every sentence, at its start and shown whole", () => {
  const boxes = [...render().split("ig-room")[1].matchAll(/<div class="ig-line[^>]*>(.*?)<\/div>/g)].map((m) => [...m[1].matchAll(/--n:(\d+)/g)].reduce((a, x) => a + +x[1], 0));
  assert.deepEqual(boxes, SENTENCES.flatMap((s) => [s.given.length + 1, s.given.length + s.hidden.length]));
  // Letters nobody guessed have no place for the reader's count once the sentence is whole.
  assert.doesNotMatch(lineHtml(reveal(start(), SENTENCES)), /ig-you/);
});
