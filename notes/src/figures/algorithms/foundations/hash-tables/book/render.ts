// Markup for the book in which a line can be erased.

import { esc } from "#lib/format.ts";
import { type Book, NAMES, SIZE, fill, letter, lost, put, search, tracks } from "./model.ts";
import { tracksSvg } from "./draw.ts";

export interface State {
  /** The name rubbed out of the full book, if any. */
  erased: string | null;
  /** Names written in since. */
  added: string[];
}

export const FULL = fill(NAMES);

export function bookOf(s: State): Book {
  const start = s.erased === null ? FULL : FULL.with(FULL.indexOf(s.erased), null);
  return s.added.reduce((b, n) => {
    // Someone who doesn't find a name writes it in again, wherever it already is.
    return put(b, n) ?? b;
  }, start);
}

const where = (book: Book, name: string) => search(book, name).lines.at(-1)!;

export function rowsHtml(s: State, live: boolean): string {
  const book = bookOf(s);
  const gone = new Set(lost(book));
  const rows = book.map((name, i) => {
    let cell = "";
    let note = "";
    if (name !== null) {
      cell = `<button type="button" class="hb-name" data-line="${i}" aria-label="Delete ${esc(name)}"${live ? "" : " disabled"}>${esc(name)}</button>`;
      if (gone.has(i)) note = `search ends at ${letter(where(book, name))}`;
    } else if (s.erased !== null && FULL.indexOf(s.erased) === i) {
      note = `<button type="button" class="hb-back" data-back${live ? "" : " disabled"}>restore ${esc(s.erased)}</button>`;
    }
    return `<li class="hb-row${gone.has(i) ? " hb-lost" : ""}"><span class="hb-letter">${letter(i)}</span><span class="hb-cell">${cell}</span><span class="hb-note">${note}</span></li>`;
  });
  const cut = (t: { to: number }) => (gone.has(t.to) ? where(book, book[t.to]!) : null);
  // A second copy that is never reached was found first; its line would say nothing.
  const drawn = tracks(book).filter((t) => !(gone.has(t.to) && book[where(book, book[t.to]!)] === book[t.to]));
  return `<ol class="hb-rows">${rows.join("")}</ol>${tracksSvg(drawn, cut)}`;
}

export function statusHtml(s: State, problem = ""): string {
  if (problem) return `<span class="hb-bad">${esc(problem)}</span>`;
  const book = bookOf(s);
  const names = [...new Set(lost(book).map((i) => book[i]!))];
  const twice = names.filter((n) => book[where(book, n)] === n);
  const missed = names.filter((n) => !twice.includes(n));
  const parts: string[] = [];
  if (s.erased) parts.push(`<b>${esc(s.erased)}</b> is deleted.`);
  const latest = s.added.at(-1);
  if (latest) parts.push(`<b>${esc(latest)}</b> went into slot ${letter(where(book, latest))}.`);
  if (twice.length) parts.push(`The table now has two copies of <b>${esc(twice[0])}</b>.`);
  const total = book.filter(Boolean).length;
  if (missed.length) parts.push(`<span class="hb-bad">${missed.length === 1 ? "1 key" : `${missed.length} keys`} still in the table can’t be found.</span>`);
  else if (!twice.length) parts.push(`All ${s.erased ? "the other " : ""}${total} keys can be found.`);
  return parts.join(" ");
}

/** What fits on a line. */
const LONGEST = 11;

/** Why a name can't be written in, or an empty string. */
export function refuse(s: State, name: string): string {
  if (!/^[a-p][a-z]*$/.test(name)) return "A key here has letters only and starts with A to P.";
  if (name.length > LONGEST) return `A slot has room for ${LONGEST} letters.`;
  if (put(bookOf(s), name) === null) return `All ${SIZE} slots are taken.`;
  return "";
}

export const START: State = { erased: "apple", added: [] };

export function render(): string {
  return `<div class="hb-sheet" data-part="rows">${rowsHtml(START, false)}</div>
<div class="hb-panel"><p class="hb-status" data-part="status" aria-live="polite">${statusHtml(START)}</p>
<form class="hb-form" data-part="form"><label>Insert a key <input name="word" type="text" value="apricot" maxlength="60" autocomplete="off" autocapitalize="none" spellcheck="false" disabled></label> <button type="submit" disabled>Insert</button></form>
<p class="hb-key">An arrow runs from a key’s home slot to the slot it is in. Select a key to delete it from the full table.</p></div>`;
}
