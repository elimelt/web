// Markup for the key choice figure: the sessions as a grid to tick, the four
// keys, and the groups that arrive on three machines.

import { esc } from "#lib/format.ts";
import { ASKED, BOOKS, KEYS, SESSIONS, answer, shuffle, type Group, type Key } from "./model.ts";

export const START: Key = "pair";
/** The key and the value of each record. */
const LABEL: Record<Key, [string, string]> = {
  session: ["session", "its books"],
  book: ["book", "session number"],
  pair: ["pair of books", "1"],
  row: ["book", "the session's other books"],
};

const book = (b: number): string => (ASKED.includes(b) ? `<b class="kc-${ASKED.indexOf(b) ? "b" : "a"}">${esc(BOOKS[b])}</b>` : esc(BOOKS[b]));

function valueHtml(kind: Key, value: number[]): string {
  if (kind === "pair") return "1";
  if (kind === "book") return `session ${value[0] + 1}`;
  return value.map(book).join(", ");
}

const asked = (g: Group): boolean => g.names.length === 2 && ASKED.every((b) => g.names.includes(b));

export function groupsHtml(kind: Key, sessions: boolean[][]): string {
  return shuffle(kind, sessions)
    .machines.map((groups, m) => {
      const cards = groups
        .map((g) => {
          const head = kind === "session" ? g.key : g.names.map(book).join(" + ");
          return `<div class="kc-group${asked(g) ? " kc-asked" : ""}"><p>${head}</p><ul${kind === "row" ? ' class="kc-lists"' : ""}>${g.values.map((v) => `<li>${valueHtml(kind, v)}</li>`).join("")}</ul></div>`;
        })
        .join("");
      return `<div class="kc-machine"><p class="kc-name">Machine ${m + 1}</p><div class="kc-cards">${cards || "<i>no groups</i>"}</div></div>`;
    })
    .join("");
}

const times = (n: number): string => (n === 0 ? "never" : n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

export function verdictHtml(kind: Key, sessions: boolean[][]): string {
  const s = shuffle(kind, sessions);
  const n = answer(kind, s);
  const [a, b] = ASKED;
  const sent = `<span class="kc-sent">${s.records} record${s.records === 1 ? "" : "s"} sent</span>`;
  const where = sessions.filter((x) => x[a] && x[b]).length;
  const missing = ASKED.filter((k) => !sessions.some((x) => x[k]));
  let text: string;
  if (missing.length && n === null) {
    text = `No session has ${missing.map(book).join(" or ")}, so there is nothing to count.`;
  } else if (kind === "session") {
    text = where > 1 ? `The two books occur together in ${where} sessions, and each session is a group of its own.` : "Each group holds one session, and none receives the others.";
  } else if (kind === "book") {
    text = `One group lists the sessions with ${book(a)}, another those with ${book(b)}. No group has both lists.`;
  } else if (n === 0) {
    text = `Together: never. No group receives both books.`;
  } else if (kind === "pair") {
    text = `Together: ${times(n!)}. The group ${book(a)} + ${book(b)} has one record for each time.`;
  } else {
    text = `Together: ${times(n!)}. In the group ${book(a)}, ${n} of the lists ${n === 1 ? "has" : "have"} ${book(b)}.`;
  }
  return `<span class="${n === null ? "kc-no" : "kc-yes"}">${text}</span> ${sent}`;
}

export function gridHtml(sessions: boolean[][], live: boolean): string {
  const head = BOOKS.map((_, b) => `<th scope="col">${book(b)}</th>`).join("");
  const rows = sessions
    .map((s, i) => {
      const cells = s
        .map((has, b) => `<td><input type="checkbox" data-s="${i}" data-b="${b}" aria-label="${esc(BOOKS[b])} in session ${i + 1}"${has ? " checked" : ""}${live ? "" : " disabled"}></td>`)
        .join("");
      return `<tr><th scope="row">${i + 1}</th>${cells}</tr>`;
    })
    .join("");
  return `<table><thead><tr><td>session</td>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

export function render(): string {
  const keys = KEYS.map((k) => `<label><input type="radio" name="kc-key" value="${k}"${k === START ? " checked" : ""} disabled><b>${LABEL[k][0]}</b><span>${LABEL[k][1]}</span></label>`).join("");
  return `<div class="kc-grid">${gridHtml(SESSIONS, false)}</div>
<fieldset class="kc-keys"><legend>What map sends for each session</legend><p aria-hidden="true"><b>key</b><span>value</span></p>${keys}</fieldset>
<div class="kc-machines" data-part="machines">${groupsHtml(START, SESSIONS)}</div>
<p class="kc-verdict" data-part="verdict" aria-live="polite">${verdictHtml(START, SESSIONS)}</p>`;
}
