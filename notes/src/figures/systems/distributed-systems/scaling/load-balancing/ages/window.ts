// What the picture of the servers shows: a stretch of one run, as pieces of
// time in which a server holds a constant number of requests.

import { simulate, type Setting } from "./model.ts";

export const SPAN = 60; // service times drawn
export const ROWS = 40; // servers drawn, of all there are
const SEED = 4;

export interface Piece {
  row: number;
  from: number;
  to: number;
  held: number;
}
export interface Window {
  pieces: Piece[];
  /** When the board was copied, in service times from the left edge. */
  copies: number[];
}

/** The window opens at a copy of the board, once the run has settled. */
export function look(s: Setting): Window {
  const start = s.age ? Math.ceil(300 / s.age) * s.age : 300;
  const pieces: Piece[] = [];
  const copies: number[] = [];
  const since = new Array<number>(s.n).fill(0);
  const held = new Array<number>(s.n).fill(0);
  const close = (row: number, time: number) => {
    const from = Math.max(0, since[row] - start);
    const to = Math.min(SPAN, time - start);
    if (row < ROWS && held[row] && to > from) pieces.push({ row, from, to, held: held[row] });
  };
  simulate(s, SEED, (time) => time >= start + SPAN, {
    change(time, server, count) {
      close(server, time);
      since[server] = time;
      held[server] = count;
    },
    board(time) {
      if (time >= start - 1e-9) copies.push(time - start);
    },
  });
  for (let row = 0; row < ROWS; row++) close(row, start + SPAN);
  // The servers are alike, so they may stand in any order: here, by when each was fullest.
  const peak = Array.from({ length: ROWS }, () => ({ held: 0, at: 0 }));
  for (const p of pieces) if (p.held > peak[p.row].held) peak[p.row] = { held: p.held, at: p.from };
  const order = peak.map((_, row) => row).sort((a, b) => peak[a].at - peak[b].at);
  const place = order.reduce((to, row, i) => ((to[row] = i), to), new Array<number>(ROWS));
  for (const p of pieces) p.row = place[p.row];
  return { pieces, copies };
}
