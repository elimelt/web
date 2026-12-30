// Markup for the board: its squares, the missing one, the reader's piece, and
// once that piece works, the 20 others that the same move puts down.

import { SIZE, judge, tile, type Cell, type Piece, type Verdict } from "./model.ts";

export interface State {
  hole: Cell;
  piece: Piece;
}
export const START: State = { hole: [2, 5], piece: { row: 4, col: 1, out: 1 } };

const U = 40;
export const SIDE = U * SIZE;
const PLACES = ["top left", "top right", "bottom left", "bottom right"];

/** An L as a path: the block's outline with one corner square pushed in. */
function outline(out: number): string {
  const x = (n: number) => (out % 2 ? n : 2 - n) * U;
  const y = (n: number) => (out >> 1 ? n : 2 - n) * U;
  return `M${x(0)} ${y(0)}H${x(2)}V${y(1)}H${x(1)}V${y(2)}H${x(0)}Z`;
}

const at = (row: number, col: number): string => `translate(${col * U} ${row * U})`;

const labelOf = (n: number): string => (n === 0 ? "none missing" : n === 1 ? "one missing" : `${n} missing`);

function board({ hole, piece }: State, v: Verdict, live: boolean): string {
  const wash = v.works ? "" : v.gone.map((n, q) => (n === 1 ? `<rect class="iq-ok" x="${(q % 2) * SIDE / 2}" y="${(q >> 1) * SIDE / 2}" width="${SIDE / 2}" height="${SIDE / 2}"/>` : "")).join("");
  const rest = v.works
    ? tile(hole)
        .slice(1)
        .map((t) => `<path class="iq-piece iq-depth${t.depth}" transform="${at(t.piece.row, t.piece.col)}" d="${outline(t.piece.out)}"/>`)
        .join("")
    : "";
  const lines = Array.from({ length: SIZE + 1 }, (_, i) => `M${i * U} 0V${SIDE}M0 ${i * U}H${SIDE}`).join("");
  const grab = live ? ' tabindex="0" role="button"' : "";
  return `<svg viewBox="-3 -3 ${SIDE + 6} ${SIDE + 6}">
${wash}<path class="iq-grid" d="${lines}"/>${rest}
<path class="iq-cut" d="M${SIDE / 2} 0V${SIDE}M0 ${SIDE / 2}H${SIDE}"/><rect class="iq-edge" width="${SIDE}" height="${SIDE}"/>
<g data-move="piece" transform="${at(piece.row, piece.col)}"${grab} aria-label="Piece in rows ${piece.row + 1} and ${piece.row + 2}, columns ${piece.col + 1} and ${piece.col + 2}, open at the ${PLACES[piece.out]}. Arrow keys move it, Enter turns it."><path class="iq-piece iq-depth0" d="${outline(piece.out)}"/></g>
<g data-move="hole" transform="${at(hole[0], hole[1])}"${grab} aria-label="Missing square, row ${hole[0] + 1}, column ${hole[1] + 1}. Arrow keys move it."><rect class="iq-hole" width="${U}" height="${U}"/><path class="iq-cross" d="M10 10L30 30M30 10L10 30"/></g>
</svg>`;
}

const tags = (v: Verdict, qs: number[]): string => qs.map((q) => `<span class="${v.gone[q] === 1 ? "iq-yes" : ""}"><span class="iq-hid">${PLACES[q]} quarter: </span>${labelOf(v.gone[q])}</span>`).join("");

export function word(v: Verdict): string {
  if (v.overlaps) return "The piece lies on the missing square.";
  if (v.works) return "Four smaller boards, each with one square missing. The same move fills them, with 20 more pieces.";
  const n = v.gone.filter((g) => g === 1).length;
  return `${["None", "One", "Two", "Three"][n]} of the four quarters ${n > 1 ? "are boards" : "is a board"} with one square missing.`;
}

export function html(s: State, live: boolean): { top: string; board: string; bottom: string; word: string } {
  const v = judge(s.hole, s.piece);
  return { top: tags(v, [0, 1]), board: board(s, v, live), bottom: tags(v, [2, 3]), word: word(v) };
}

export function render(): string {
  const h = html(START, false);
  return `<div class="iq-tags" data-part="top">${h.top}</div>
<div class="iq-board" data-part="board">${h.board}</div>
<div class="iq-tags" data-part="bottom">${h.bottom}</div>
<p class="iq-word" data-part="word" aria-live="polite">${h.word}</p>`;
}
