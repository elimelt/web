// The story model writes on from 200 openings under each decoder.
//
//   node stories.ts > stories.jsonl        (about 15 minutes on one core)
//   python3 stories.py <corpora> > stories.json
//
// Openings are first sentences the model made up itself (top-p 0.9, one seed
// each). Each story runs for at most 200 tokens. The decoder is the page's.

import { model } from "#lib/tiny-llama.node.ts";
import { type Knobs, type Step, piece, repeats, reshape, softmax, write } from "../../../../src/figures/ml/nlp/decoding-strategies/story/model.ts";

const N = 200;
const MOST = 200;
const DECODERS: Record<string, Knobs> = {
  greedy: { temperature: 0 },
  "greedy, penalty 1.2": { temperature: 0, penalty: 1.2 },
  "T 0.3": { temperature: 0.3 },
  "T 0.5": { temperature: 0.5 },
  "T 0.7": { temperature: 0.7 },
  "T 1": { temperature: 1 },
  "T 1.3": { temperature: 1.3 },
  "top-k 10": { temperature: 1, topK: 10 },
  "top-k 40": { temperature: 1, topK: 40 },
  "top-p 0.8": { temperature: 1, topP: 0.8 },
  "top-p 0.9": { temperature: 1, topP: 0.9 },
  "top-p 0.95": { temperature: 1, topP: 0.95 },
  "T 0.7, top-p 0.9": { temperature: 0.7, topP: 0.9 },
};

const text = (tokens: number[]): string => tokens.map((t) => piece(model, t)).join("");
const ids = (steps: Iterable<Step>): number[] => Array.from(steps, (s) => s.token);
const openings: string[] = [];
for (let seed = 0; openings.length < N; seed++) {
  const story = text(ids(write(model, "", { temperature: 1, topP: 0.9 }, seed, 60))).trim();
  const first = /^[^.!?"\n]{12,}[.!?]/.exec(story)?.[0];
  if (first && !openings.includes(first)) openings.push(first);
}

/** Ends in a phrase of two or more tokens said three times running (Holtzman et al.). */
function loops(tokens: number[]): boolean {
  for (let n = 2; 3 * n <= tokens.length; n++) {
    const tail = (k: number) => tokens.slice(tokens.length - (k + 1) * n, tokens.length - k * n).join();
    if (tail(0) === tail(1) && tail(1) === tail(2)) return true;
  }
  return false;
}

const part = process.argv[2];
for (const [name, knobs] of Object.entries(DECODERS).filter((_, i) => !part || i % 3 === Number(part))) {
  openings.forEach((opening, i) => {
    const steps = [...write(model, opening, knobs, 1000 + i, MOST)];
    const tokens = ids(steps);
    const logp = steps.reduce((sum, s) => sum + Math.log(s.p), 0) / Math.max(steps.length, 1);
    const repeated = repeats(tokens).filter(Boolean).length;
    console.log(JSON.stringify({ name, i, n: tokens.length, repeated, loops: loops(tokens), logp, opening, text: text(tokens) }));
  });
}

// A sentence said again and again: how likely is each token, the nth time?
if (!part || part === "0") {
  openings.forEach((s, i) => {
    let { logits, kv } = model.run([1]);
    const p: number[] = [];
    for (let k = 0; k < 8; k++) {
      const ids = model.encode(s, false);
      let sum = 0;
      for (const t of ids) {
        sum += softmax(logits)[t];
        ({ logits, kv } = model.run([t], kv));
      }
      p.push(sum / ids.length);
    }
    console.log(JSON.stringify({ name: "said again", i, p }));
  });
}
// Drawing at temperature 1: how much probability lies outside the top-p 0.9 set?
if (!part || part === "3") {
  let mass = 0;
  let steps = 0;
  let kept = 0;
  for (const [i, opening] of openings.slice(0, 50).entries()) {
    let { logits, kv } = model.run(model.encode(opening));
    for (const { token } of write(model, opening, { temperature: 1 }, 1000 + i, MOST)) {
      const p = softmax(logits);
      const inside = reshape(logits, { temperature: 1, topP: 0.9 });
      steps++;
      p.forEach((x, t) => {
        if (inside[t]) kept++;
        else mass += x;
      });
      ({ logits, kv } = model.run([token], kv));
    }
  }
  console.log(JSON.stringify({ name: "tail", steps, outside: mass / steps, kept: kept / steps }));
}
