// Where the decoder's attention falls over the window, one bar for each 10
// positions. Recorded by padded-encoder-decoder-experiments/attention_profile.py.

import data from "./data.json" with { type: "json" };

export const TOP = 0.15; // the tallest bar's share fits, the same scale in both rows
const pct = (x: number): string => `${Math.round(100 * x)}%`;
const sum = (v: number[]): number => v.reduce((a, b) => a + b, 0);

/** Share on the sound, on the last 30 positions, and on the padding between. */
export function shares(v: number[]): { sound: number; end: number; between: number } {
  const s = sum(v.slice(0, Math.ceil(data.sound / 10)));
  const end = sum(v.slice(-3));
  return { sound: s, end, between: 1 - s - end };
}

/** Positions of padding between the sound and the last 30, to the nearest hundred: the bars are ten wide. */
export const between = (): number => Math.round((1500 - 30 - data.sound) / 100) * 100;

function row(v: number[], title: string): string {
  const bars = v.map((x, i) => `<i${i < data.sound / 10 ? ' class="aw-sound"' : ""} style="height:${((100 * x) / TOP).toFixed(2)}%"></i>`).join("");
  const s = shares(v);
  return `<p class="aw-title">${title}</p>
<div class="aw-plot"><div class="aw-bars" role="img" aria-label="${title}: ${pct(s.sound)} on the sound, ${pct(s.between)} on the padding, ${pct(s.end)} on the last 30 positions.">${bars}</div>
<span class="aw-on" style="left:0">${pct(s.sound)} on the sound</span><span class="aw-mid">${pct(s.between)} on about ${between().toLocaleString("en-US")} positions of padding</span><span class="aw-end">${pct(s.end)} on the last 30</span></div>`;
}

export const render = (): string => `${row(data.writing, "While it writes the sentence")}
${row(data.end, "When the sentence is written, and the next token should be the end")}`;
