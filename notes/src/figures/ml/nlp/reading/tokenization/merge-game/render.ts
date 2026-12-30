// Markup of two boards with the same words: merges chosen by hand beside byte-pair
// encoding's. A symbol takes the room of its letters, so nothing moves.

import { esc } from "#lib/format.ts";
import { FIRST, JOINS, WORDS, clean, fewest, greedy, pairs, play, size, type Game } from "./model.ts";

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

export function joinsHtml(game: Game): string {
  const made = game.joins.map((j, i) => `<li><b class="mg-cell mg-${i + 1}">${esc(j.pair.join(""))}</b> <span>saves ${j.saved}</span></li>`);
  while (made.length < JOINS) made.push(`<li><b class="mg-cell mg-empty"></b></li>`);
  return made.join("");
}

export const over = (game: Game): boolean => game.joins.length >= JOINS || !pairs(game.text).length;

/** The length, and for a finished game how good it is. */
export function totalHtml(game: Game, best?: number): string {
  const n = size(game.text);
  const end = best === undefined || !n || !over(game) ? "" : n > best ? `, but ${best} is possible` : ", the fewest possible";
  return `<b>${n}</b> symbol${n === 1 ? "" : "s"}${end}`;
}

export function render(): string {
  const words = clean(WORDS);
  const chosen = play(words, FIRST);
  const best = fewest(words);
  const bpe = greedy(words);
  return `<div class="mg-boards">
<section aria-label="Chosen merges"><h4>Chosen merges <i data-part="hint"></i></h4><div class="mg-board" data-part="chosen">${boardHtml(chosen, false)}</div>
<ol class="mg-joins" data-part="chosen-joins">${joinsHtml(chosen)}</ol>
<p class="mg-total" data-part="chosen-total" aria-live="polite">${totalHtml(chosen, best)}</p></section>
<section aria-label="Byte-pair encoding's merges"><h4>Byte-pair encoding <i data-part="turn"></i></h4><div class="mg-board" data-part="bpe">${boardHtml(bpe, false)}</div>
<ol class="mg-joins" data-part="bpe-joins">${joinsHtml(bpe)}</ol>
<p class="mg-total" data-part="bpe-total">${totalHtml(bpe)}</p></section>
</div>
<div class="mg-foot"><label>Words <input type="text" name="words" value="${WORDS}" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="60" disabled></label><button type="button" name="undo" disabled>Undo last merge</button></div>`;
}
