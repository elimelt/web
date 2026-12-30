// Markup for the map of pasts: what each database remembers, then every
// record K and A may hold, each marked with the decision it would force.

import { answer, demand, type Answer, type Known, type Proto, type Record } from "./model.ts";

export const NAMES: { [p in Proto]: string } = { "2pc": "Two-phase commit", "3pc": "Three-phase commit" };
const WORDS: { [r in Record]: string } = { ask: "undecided", new: "hasn’t voted", yes: "voted yes", ready: "ready", commit: "committed", abort: "aborted" };
const K_RECORDS: { [p in Proto]: Record[] } = { "2pc": ["ask", "commit", "abort"], "3pc": ["ask", "ready", "commit", "abort"] };
export const RECORDS: { [p in Proto]: Record[] } = { "2pc": ["new", "yes", "commit", "abort"], "3pc": ["new", "yes", "ready", "commit", "abort"] };

export const FIRST: { proto: Proto; known: Known } = { proto: "2pc", known: [null, "yes", "yes"] };

export function optionsHtml(proto: Proto, i: number, now: Record | null): string {
  const option = (value: string, words: string, on: boolean) => `<option value="${value}"${on ? " selected" : ""}>${words}</option>`;
  return (i ? "" : option("", "silent", now === null)) + RECORDS[proto].map((r) => option(r, WORDS[r], r === now)).join("");
}

export function mapHtml(proto: Proto, a: Answer): string {
  const at = new Map(a.fits.map((s) => [`${s[0]} ${s[1]}`, demand(s)]));
  const head = K_RECORDS[proto].map((k) => `<th scope="col">${WORDS[k]}</th>`).join("");
  const rows = RECORDS[proto].map((r) => {
    const cells = K_RECORDS[proto].map((k) => {
      const d = at.get(`${k} ${r}`);
      return d ? `<td><span class="cp-cell cp-${d}"><span>${d}</span></span></td>` : `<td><span class="cp-cell cp-no"><span class="cp-sr">impossible</span></span></td>`;
    });
    return `<tr><th scope="row">${WORDS[r]}</th>${cells.join("")}</tr>`;
  });
  return `<thead><tr><td class="cp-side"></td><th scope="colgroup" colspan="${K_RECORDS[proto].length}" class="cp-axis">K’s record</th></tr><tr><th class="cp-axis cp-side" scope="col">A’s record</th>${head}</tr></thead><tbody>${rows.join("")}</tbody>`;
}

export function verdictHtml(proto: Proto, known: Known, a: Answer): string {
  const who = known[0] === null ? "B and C" : "A, B and C";
  const n = a.fits.length;
  const count = (d: string) => a.fits.filter((s) => demand(s) === d).length;
  if (!n) return `<b>This can’t happen.</b> ${NAMES[proto]} never leaves these records behind.`;
  const pasts = n === 1 ? "the one past that fits" : `the ${n} pasts that fit`;
  if (a.may.length === 2) return `<b>${who} may do either</b>, as long as they do the same. Nothing in ${pasts} forbids it.`;
  if (a.may.length === 1) {
    const against = a.may[0] === "abort" ? "a commit" : "an abort";
    return `<b>${who} may ${a.may[0]}.</b> ${n === 1 ? `The one past that fits doesn’t call for ${against}.` : `None of ${pasts} calls for ${against}.`}`;
  }
  return `<b>${who} have to wait.</b> Of ${pasts}, ${count("commit")} call${count("commit") === 1 ? "s" : ""} for a commit and ${count("abort")} for an abort.`;
}

export function render(): string {
  const { proto, known } = FIRST;
  const a = answer(proto, known);
  const radio = (p: Proto) => `<label><input type="radio" name="cp-proto" value="${p}"${p === proto ? " checked" : ""} disabled> ${NAMES[p]}</label>`;
  const select = (d: string, i: number) => `<label class="cp-machine"><b>${d}</b> <select data-part="${d}" aria-label="What ${d} remembers" disabled>${optionsHtml(proto, i, known[i])}</select></label>`;
  return `<div class="cp-protos" role="radiogroup" aria-label="Protocol">${radio("2pc")}${radio("3pc")}</div>
<div class="cp-machines"><span class="cp-machine"><b>K</b> <span class="cp-silent">silent</span></span>${["A", "B", "C"].map(select).join("")}</div>
<table data-part="map">${mapHtml(proto, a)}</table>
<p class="cp-verdict" data-part="verdict" aria-live="polite">${verdictHtml(proto, known, a)}</p>`;
}
