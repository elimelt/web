// Markup of the merge game: two boards with the same words, the reader's and
// byte-pair encoding's. A symbol takes the room of its letters, so nothing moves.

import { esc } from "#lib/format.ts";
import { JOINS, WORDS, clean, greedy, pairs, play, size, type Game } from "./model.ts";

const width = (s: string): number => Array.from(s).length;

/** Colours follow the join that made a symbol. */
const madeBy = (game: Game, symbol: string): number => game.joins.findIndex((j) => j.pair.join("") === symbol) + 1;

export function boardHtml(game: Game, live: boolean): string {
  const counts = new Map(pairs(game.text).map((p) => [p.pair.join(" "), p.count]));
  return game.text
    .map((word, w) => {
      const cells = word.map((s, i) => {
        const cell = `<span class="mg-cell mg-${madeBy(game, s)}" style="--n:${width(s)}" data-at="${w}-${i}">${esc(s)}</span>`;
        if (i + 1 === word.length) return cell;
        const pair = `${s} ${word[i + 1]}`;
        const n = counts.get(pair)!;
        const label = `Merge ${s} and ${word[i + 1]}${n > 1 ? ` in all ${n} places` : ""}`;
        return cell + (live ? `<button type="button" class="mg-seam" data-pair="${esc(pair)}" data-at="${w}-${i}" aria-label="${esc(label)}"></button>` : `<span class="mg-gap"></span>`);
      });
      return `<div class="mg-word">${cells.join("")}</div>`;
    })
    .join("");
}

const times = (n: number): string => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

export function joinsHtml(game: Game, open: boolean): string {
  const made = game.joins.map((j, i) => `<li><b class="mg-cell mg-${i + 1}">${esc(j.pair.join(""))}</b> <span>${times(j.count)}</span></li>`);
  while (open && made.length < JOINS) made.push(`<li><b class="mg-cell mg-empty"></b></li>`);
  return made.join("");
}

export const totalHtml = (game: Game): string => `<b>${size(game.text)}</b> symbols`;

/** The reader's result, once there is nothing left to join. */
export function verdict(you: Game, bpe: Game, best: number): string {
  if (you.joins.length < JOINS && pairs(you.text).length) return "";
  const [y, b] = [size(you.text), size(bpe.text)];
  if (y > best) return `${best} is possible.`;
  if (y < b) return `${b - y === 1 ? "One" : b - y} fewer than byte-pair encoding, and no other three do better.`;
  return "As short as three merges can make them, and byte-pair encoding got there too.";
}

export function render(): string {
  const words = clean(WORDS);
  const you = play(words, []);
  const bpe = greedy(words);
  return `<div class="mg-boards">
<section aria-label="Your merges"><h4>You <i data-part="hint"></i></h4><div class="mg-board" data-part="you">${boardHtml(you, false)}</div>
<ol class="mg-joins" data-part="your-joins">${joinsHtml(you, true)}</ol>
<p class="mg-total" data-part="your-total" aria-live="polite">${totalHtml(you)}</p></section>
<section aria-label="Byte-pair encoding's merges"><h4>Byte-pair encoding</h4><div class="mg-board" data-part="bpe">${boardHtml(bpe, false)}</div>
<ol class="mg-joins" data-part="bpe-joins">${joinsHtml(bpe, false)}</ol>
<p class="mg-total" data-part="bpe-total">${totalHtml(bpe)}</p></section>
</div>
<div class="mg-foot"><label>Words <input type="text" name="words" value="${WORDS}" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="60" disabled></label><button type="button" name="undo" disabled>Undo</button><span class="mg-verdict" data-part="verdict" aria-live="polite"></span></div>`;
}
