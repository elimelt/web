import { LINES, N, K, Q, SENT, at, parse, receive, same, word, type Line, type Received, type Word } from "./model.ts";

export interface Cell { cls: string; label: string; pressed: boolean }

/** Row by row from value 6 down to 0, as the grid is drawn. */
export function cells(w: Word, r: Received): Cell[] {
  const sent = word(SENT);
  const out: Cell[] = [];
  for (let y = Q - 1; y >= 0; y--)
    for (let x = 0; x < N; x++) {
      const got = w[x] === y;
      const was = sent[x] === y;
      const line = r.found !== null && at(r.found, x) === y;
      const right = r.found !== null && same(r.found, SENT);
      const cls = ["rs-cell", got && "rs-got", got && !was && "rs-wrong", was && "rs-sent", line && (right ? "rs-line" : "rs-false")].filter(Boolean).join(" ");
      const notes = [got && (was ? "received as sent" : "received, wrong"), !got && was && "sent", line && "on the line found"].filter(Boolean);
      out.push({ cls, pressed: got, label: `x = ${x}, value ${y}${notes.length ? ": " + notes.join(", ") : ""}` });
    }
  return out;
}

export const heads = (w: Word): string => w.map((y, x) => `<span class="${y === null ? "rs-lost" : ""}">${y === null ? "erased" : x}</span>`).join("");

export const formula = ([c, d]: Line): string => (d === 0 ? `${c}` : `${c ? `${c} + ` : ""}${d === 1 ? "" : d}<i>x</i>`);

/** A dot for each of the 49 lines, in the row for the symbols it goes through. */
export function tally(r: Received): string {
  return r.through
    .map((lines, count) => {
      const dots = lines
        .slice()
        .sort((a, b) => Number(same(b, SENT)) - Number(same(a, SENT)))
        .map((l) => `<i class="${same(l, SENT) ? "rs-is-sent" : ""}"></i>`)
        .join("");
      const has = lines.some((l) => same(l, SENT)) ? ", among them the line that was sent" : "";
      return `<li class="${count >= r.needed ? "rs-enough" : ""}" aria-label="Through ${count} symbols: ${lines.length} ${lines.length === 1 ? "line" : "lines"}${has}"><b>${count}</b><span aria-hidden="true">${dots}</span></li>`;
    })
    .reverse()
    .join("");
}

const some = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;

export function verdict(r: Received): string {
  const cost = 2 * r.errors + r.erasures;
  const lead = `${some(r.errors, "error")} and ${some(r.erasures, "erasure")}: 2 · ${r.errors} + ${r.erasures} = ${cost}, ${cost > N - K ? "more than" : cost < N - K ? "less than" : "equal to"} <i>n</i> − <i>k</i> = ${N - K}.`;
  const need = `A line is accepted if it goes through at least ${r.needed} of the ${N - r.erasures} received symbols.`;
  if (N - r.erasures < K) return `${lead} ${N - r.erasures === 0 ? "Nothing arrived, so every line is possible" : "One symbol lies on seven lines"}, and the receiver reports a failure.`;
  if (!r.found) return `${lead} ${need} None does, and the receiver reports a failure.`;
  const data = `${at(r.found, 0)} and ${at(r.found, 1)}`;
  if (same(r.found, SENT)) return `${lead} ${need} Only <b>${formula(r.found)}</b> does, and the receiver returns the data ${data}, as sent.`;
  return `${lead} ${need} Only ${formula(r.found)} does, and the receiver returns <b class="rs-bad">the wrong data, ${data}</b>.`;
}

export function render(start: string): string {
  const w = parse(start);
  const r = receive(w);
  const list = cells(w, r);
  const rows = Array.from({ length: Q }, (_, row) => {
    const y = Q - 1 - row;
    const buttons = list
      .slice(row * N, row * N + N)
      .map((c, x) => `<button type="button" class="${c.cls}" data-x="${x}" data-y="${y}" tabindex="${x === 0 && y === w[0] ? 0 : -1}" aria-label="${c.label}" aria-pressed="${c.pressed}" disabled></button>`)
      .join("");
    return `<span class="rs-y" aria-hidden="true">${y}</span>${buttons}`;
  }).join("");
  return `<div class="rs-board"><div class="rs-plot"><p>Received value at each <i>x</i>. Press a square to change it, a dot to erase it.</p>
<div class="rs-grid" data-part="grid" role="group" aria-label="Six places across, values 0 to 6 up. Arrow keys move, Enter changes or erases.">${rows}<span></span><span class="rs-heads" data-part="heads" aria-hidden="true">${heads(w)}</span></div></div>
<div class="rs-side"><p>The ${LINES.length} lines, by the number of received symbols that they go through</p><ol class="rs-tally" data-part="tally">${tally(r)}</ol>
<p class="rs-key"><i class="rs-is-sent"></i> the line that was sent</p></div></div>
<p class="rs-verdict" data-part="verdict" aria-live="polite">${verdict(r)}</p>
<button type="button" class="rs-reset" data-part="reset" disabled>Restore the codeword</button>`;
}
