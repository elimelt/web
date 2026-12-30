// Markup for the ballot table. The same function draws the page as built and
// every state after a tap.

import { VALUES, GOALS, SERVERS, chosen, open, say, won, type Table } from "./model.ts";

const hue = (name: string): string => `bt-${name.toLowerCase()}`;

function cell(t: Table, n: number, s: number): string {
  const b = t.ballots[n - 1];
  const kind = open(t, n, s);
  const promise = b.promises.find((p) => p.server === s);
  const said = promise ? `<span class="bt-said">${promise.had ? `${promise.had.value}, in ${promise.had.ballot}` : "no value"}</span>` : "";
  if (b.votes.includes(s)) {
    // The reply stays above the vote: it is what allowed the accept request.
    const forgot = b.forgotten.includes(s);
    return `<td class="bt-voted">${said}<span class="bt-vote ${hue(b.offer!)}${forgot ? " bt-forgot" : ""}"><b>${b.offer}</b><small>${forgot ? "erased" : "accepted"}</small></span></td>`;
  }
  let act = "";
  if (kind === "ask") act = `<button type="button" data-move="${n}${s}" aria-label="Send prepare for ballot ${n} to S${s}" disabled>prepare</button>`;
  else if (kind === "offer") act = `<button type="button" data-move="${n}${s}" aria-label="Send accept for ballot ${n} with ${b.offer} to S${s}" disabled>accept ${b.offer}</button>`;
  else if (n < t.servers[s - 1].promised) act = `<span class="bt-closed">promised ${t.servers[s - 1].promised}</span>`;
  return `<td${act.includes("bt-closed") ? ' class="bt-shut"' : ""}>${said}${act}</td>`;
}

function row(t: Table, n: number): string {
  const b = t.ballots[n - 1];
  const owner = VALUES[n - 1];
  const done = won(b);
  let line = `own value ${owner}`;
  if (done) line = `<b class="bt-mark ${hue(b.offer!)}">chose ${b.offer}</b>`;
  else if (b.offer) line = `<b class="bt-mark ${hue(b.offer)}">${b.because ? "must propose" : "proposes"} ${b.offer}</b>`;
  const cells = Array.from({ length: SERVERS }, (_, i) => cell(t, n, i + 1)).join("");
  return `<tr${done ? ` class="bt-chose ${hue(b.offer!)}"` : ""}><th scope="row">Ballot ${n}<small>${line}</small></th>${cells}</tr>`;
}

export function gridHtml(t: Table, wipe: boolean): string {
  const heads = Array.from({ length: SERVERS }, (_, i) => {
    const button = wipe ? `<button type="button" data-move="w${i + 1}" aria-label="Wipe the disk of S${i + 1}" disabled>wipe disk</button>` : "";
    return `<th scope="col">S${i + 1}${button}</th>`;
  }).join("");
  return `<thead><tr><td></td>${heads}</tr></thead><tbody>${t.ballots.map((_, i) => row(t, i + 1)).join("")}</tbody>`;
}

export function sayHtml(t: Table): string {
  const line = say(t) || "Nothing has been sent. Any ballot can start.";
  return chosen(t).length > 1 ? `<b class="bt-bad">Two values are chosen.</b> ${line}` : line;
}

export const goalsHtml = (met: ReadonlySet<string>): string =>
  GOALS.map((g) => `<li class="${met.has(g.id) ? "bt-met" : ""}"><svg viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1" y="1" width="16" height="16" rx="3"/>${met.has(g.id) ? '<path stroke-width="2" d="M4.5 9.5l3 3 6-7"/>' : ""}</svg><span>${g.text}${met.has(g.id) ? '<span class="bt-sr"> Done.</span>' : ""}</span></li>`).join("");

export function render(t: Table, o: { goals: boolean; wipe: boolean }): string {
  return `<table data-part="grid">${gridHtml(t, o.wipe)}</table>
<p data-part="say" class="bt-say" aria-live="polite">${sayHtml(t)}</p>
<p class="bt-back"><button type="button" data-part="undo" disabled>Undo</button> <button type="button" data-part="clear" disabled>Reset</button></p>
${o.goals ? `<ul data-part="goals" class="bt-goals" aria-label="Outcomes reached so far">${goalsHtml(new Set(GOALS.filter((g) => g.met(t)).map((g) => g.id)))}</ul>` : ""}`;
}
