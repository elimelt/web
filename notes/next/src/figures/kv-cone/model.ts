// Which K,V pairs of a second prompt equal those of the first, layer by
// layer, computed with the model in shared/tiny-llama.ts.

import { sameKV, type TinyLlama } from "../../lib/tiny-llama.ts";

export const FIRST = "Sue was scared. Mom gave her a hug. Mom saw her face. She was very";
export const OPENING = "Sue was scared. Mom gave her a kiss. Mom saw her face. She was very";

/** One tap on a word swaps it for this. Each pair has the same number of tokens, so no later word moves. */
export const SWAPS: Record<string, string> = {
  Sue: "Mia", Mia: "Sue", "scared.": "brave.", "brave.": "scared.", Mom: "Ben", Ben: "Mom", gave: "made", made: "gave",
  "hug.": "kiss.", "kiss.": "hug.", "face.": "eyes.", "eyes.": "face.", She: "He", He: "She", very: "so", so: "very",
};

export const LIMIT = 100;

export interface Column {
  word: string;
  /** Per layer: every token of the word holds the same bits as in the first prompt. */
  same: boolean[];
}

export interface View {
  columns: Column[];
  /** Leading words whose whole column is unchanged. */
  prefix: number;
  next: { word: string; p: number };
}

export const split = (text: string): string[] => text.trim().split(/\s+/).filter(Boolean);

interface Read {
  words: string[];
  ids: number[];
  /** Word i covers tokens [ends[i-1], ends[i]). Token 0 is the start marker. */
  ends: number[];
}

function read(model: TinyLlama, text: string): Read {
  const words = split(text);
  const ids = [1];
  const ends: number[] = [];
  for (const w of words) {
    ids.push(...model.encode(w, false));
    ends.push(ids.length);
  }
  return { words, ids, ends };
}

export function compare(model: TinyLlama, text: string): View {
  const a = read(model, FIRST);
  const b = read(model, text);
  const ka = model.run(a.ids).kv;
  const run = model.run(b.ids);
  const columns = b.words.map((word, i): Column => {
    const from = i ? b.ends[i - 1] : 1;
    const to = b.ends[i];
    return {
      word,
      same: Array.from({ length: model.layers }, (_, l) => {
        for (let t = from; t < to; t++) if (t >= ka.n || !sameKV(ka, t, run.kv, t, l, model.kvWidth)) return false;
        return true;
      }),
    };
  });
  const cut = columns.findIndex((c) => c.same.includes(false));
  return { columns, prefix: cut < 0 ? columns.length : cut, next: model.nextWord(run) };
}
