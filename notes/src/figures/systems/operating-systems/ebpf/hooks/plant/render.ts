import { count, esc } from "#lib/format.ts";
import { changed, type Board, type State } from "./model.ts";

const bytes = (first: string, now: string): string => {
  const diff = changed(first, now);
  return now
    .split(" ")
    .map((b, i) => (diff[i] ? `<b>${b}</b>` : b))
    .join(" ");
};

const wrong = (n: number): boolean => n !== 4;

/** One button for each instruction, with the results of those already tried. */
export function rowsHtml(board: Board, planted: number, tried: ReadonlySet<number>): string {
  const top = Math.max(...board.rows.map((r) => r.cost ?? 0));
  return board.rows
    .map((r, i) => {
      const seen = tried.has(i);
      const answer = r.states.at(-1)!.answer;
      const sum = seen && answer !== undefined ? count(answer) : "";
      const cost = !seen ? "" : r.cost === null ? "refused" : `${count(Math.round(r.cost))}${board.costUnit}<i class="pl-bar pl-${r.way}" style="width:${((r.cost / top) * 100).toFixed(2)}%"></i>`;
      return `<button type="button" value="${i}" aria-pressed="${i === planted}" disabled><small>+${r.at}</small> <code>${esc(r.text)}</code>${board.answers ? ` <span class="pl-sum${answer !== undefined && wrong(answer) ? " pl-wrong" : ""}">${sum}</span>` : ""} <span class="pl-time">${cost}</span></button>`;
    })
    .join("");
}

export function statesHtml(board: Board, planted: number): string {
  const { states, way } = board.rows[planted];
  const box = (s: State, i: number): string =>
    `<li><span class="pl-when">${s.when}</span> <code class="${s.bytes.startsWith("cc") ? "pl-trap" : `pl-${way}`}">${bytes(states[0].bytes, s.bytes)}</code> <span class="pl-what">${esc(s.what)}</span>${s.answer === undefined ? "" : ` <span class="pl-says${wrong(s.answer) ? " pl-wrong" : ""}">${i === 0 ? "add(2, 2)" : i === 1 ? "first call" : "later calls"} → ${count(s.answer)}</span>`}</li>`;
  return states.map(box).join("");
}

export function render(board: Board): string {
  const all = new Set(board.rows.keys());
  return `<p class="pl-head" aria-hidden="true"><span>Probe on</span>${board.answers ? "<span>add(2, 2)</span>" : ""}<span>${board.costHead}</span></p>
<div class="pl-rows" data-part="rows">${rowsHtml(board, board.shown, all)}</div>
<ol class="pl-states" data-part="states" aria-live="polite">${statesHtml(board, board.shown)}</ol>`;
}
