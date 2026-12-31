import sentences from "./sentences.json" with { type: "json" };
import { ENOUGH, over, reveal, score, start, type Game, type Sentence, type Tally } from "./model.ts";

export const SENTENCES: Sentence[] = sentences;

/** The figure opens on the first sentence shown whole, with the program's counts. */
export const opening = (): Game => reveal(start(), SENTENCES);

/** How strongly a count is tinted: 1 not at all, 27 the most. */
const tint = (n: number) => (n === 1 ? "" : ` style="background:color-mix(in srgb, var(--c-purple) ${Math.round((55 * Math.log2(n)) / Math.log2(27))}%, transparent)"`);
const num = (n: number | null | undefined, who: string) =>
  n == null ? `<i class="ig-${who} ig-none"></i>` : `<i class="ig-${who}"${tint(n)}>${n}</i>`;
const cell = (letter: string, you: number | null | undefined, program: number | null, done: boolean) =>
  `<span class="ig-cell"><b>${letter === " " ? '<span class="ig-space"></span>' : letter}</b>${num(program, "program")}${done && you == null ? "" : num(you, "you")}</span>`;

/**
 * The letters known so far with the counts under them, then the place being guessed.
 * In a finished sentence the letters nobody guessed have no place for the reader's count.
 */
export function lineHtml(g: Game, all = SENTENCES): string {
  const s = all[g.sentence];
  const known = s.given + s.hidden.slice(0, g.found);
  const done = over(g, all);
  const cells = [...known].map((x, i) => cell(x, i < s.given.length ? null : g.counts[g.sentence][i - s.given.length], s.program[i], done));
  if (!done) cells.push('<span class="ig-cell ig-here"><b>?</b><i class="ig-program ig-none"></i><i class="ig-you ig-none"></i></span>');
  // A line may break only after a space.
  const words: string[] = [""];
  cells.forEach((c, i) => {
    words[words.length - 1] += c;
    if (known[i] === " " && i + 1 < cells.length) words.push("");
  });
  return words.map((w) => `<span class="ig-word">${w}</span>`).join("");
}

/**
 * Empty boxes as large as each sentence at its start, above the keys, and shown whole.
 * They lie unseen behind the game, so it keeps one height from the first letter
 * to "show the sentence", and the text below stays where it is.
 */
const roomHtml = (): string => {
  const words = (text: string) => (text.match(/[a-z]+ ?/g) ?? []).map((w) => `<i style="--n:${w.length}"></i>`).join("");
  return SENTENCES.map((s) => `<div class="ig-line">${words(s.given)}<i style="--n:1"></i></div><div class="ig-line ig-whole">${words(s.given + s.hidden)}</div>`).join("");
};

const bits = (t: Tally) => (t.bounds ? `${t.bounds[0].toFixed(1)} to ${t.bounds[1].toFixed(1)}` : "");

export function scoreHtml(g: Game, all = SENTENCES): string {
  const { you, program } = score(g, all);
  const row = (name: string, where: string, t: Tally) =>
    `<tr><th scope="row">${name} <small>${where}</small></th><td>${t.letters}</td><td>${t.guesses}</td><td>${bits(t) || "–"}</td></tr>`;
  const wait = `, shown after ${ENOUGH} letters`;
  const early = program.letters < ENOUGH;
  return `<table><thead><tr><td></td><th scope="col">letters</th><th scope="col">guesses</th><th scope="col">bits a letter</th></tr></thead>
<tbody>${row("the program", "upper counts", program)}${row("you", "lower counts", you)}</tbody></table>
<p class="ig-wait"${early ? "" : ` data-room="${wait}"`}>Bits a letter: lower and upper estimates of the entropy from these counts${early ? wait : ""}.</p>`;
}

const KEYS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
export const keysHtml = (): string =>
  [...KEYS.map((r) => [...r]), [" "]]
    .map((r) => `<div>${r.map((k) => `<button type="button" tabindex="-1" data-key="${k}"${k === " " ? ' class="ig-bar"' : ""}>${k === " " ? "space" : k}</button>`).join("")}</div>`)
    .join("");

export function render(): string {
  const g = opening();
  return `<div class="ig-play"><div><div class="ig-line" data-part="line" tabindex="0" role="application" aria-label="Guess the next letter by typing it">${lineHtml(g)}</div>
<noscript><p>Guessing the letters yourself needs JavaScript.</p></noscript>
<p class="ig-say" data-part="say" role="status"></p>
<div class="ig-keys" data-part="keys" hidden>${keysHtml()}</div>
<p class="ig-next" data-part="after"><button type="button" data-part="next">Guess the next sentence</button></p></div>
<div class="ig-room" aria-hidden="true">${roomHtml()}</div></div>
<div class="ig-score" data-part="score">${scoreHtml(g)}</div>`;
}
