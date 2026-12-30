// Markup for the table of keys: a row for each message, a column for each key.

import { WORDS, after, cipher, explains } from "./model.ts";

export const START = { seen: 2, keys: [0, 1, 2, 3] };

export const verdict = (seen: number, message: number, keys: number[]): string => {
  const [top, bottom] = after(seen, keys)[message];
  return top === 0 ? "ruled out" : top === bottom ? "certain" : `${top}/${bottom}`;
};

export function summary(seen: number, keys: number[]): string {
  const left = WORDS.filter((_, m) => explains(m, seen, keys).length > 0).length;
  return left === 4 ? `Given cipher ${WORDS[seen]}, every message is as likely as before.` : `Given cipher ${WORDS[seen]}, only ${left} of the 4 messages ${left === 1 ? "is" : "are"} possible.`;
}

export function render(): string {
  const { seen, keys } = START;
  const head = keys.map((k) => `<th scope="col"><button type="button" data-key="${k}" aria-pressed="true" aria-label="Key ${WORDS[k]} in use" disabled>${WORDS[k]}</button></th>`).join("");
  const body = WORDS.map((word, m) => {
    const cells = keys.map((k) => {
      const c = cipher(m, k);
      return `<td data-cell="${m}${k}"${c === seen ? ' class="kt-hit"' : ""}>${WORDS[c]}</td>`;
    });
    return `<tr><th scope="row">${word}</th>${cells.join("")}<td class="kt-prior">1/4</td><td class="kt-after" data-part="after${m}">${verdict(seen, m, keys)}</td></tr>`;
  }).join("");
  const radios = WORDS.map((w, c) => `<label><input type="radio" name="pb-seen" value="${c}"${c === seen ? " checked" : ""} disabled><span>${w}</span></label>`).join("");
  return `<fieldset class="kt-seen"><legend>Cipher seen</legend>${radios}</fieldset>
<table><thead><tr><td></td><th colspan="4" scope="colgroup">key (press to remove)</th><th colspan="2" scope="colgroup">probability of the message</th></tr>
<tr><th scope="col">message</th>${head}<th scope="col">before</th><th scope="col">after</th></tr></thead><tbody>${body}</tbody></table>
<p class="kt-sum" role="status" data-part="summary">${summary(seen, keys)}</p>`;
}
