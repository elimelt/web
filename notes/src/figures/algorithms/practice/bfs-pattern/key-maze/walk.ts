// Markup for the maze that the reader walks.

import { H, W, begin, door, dots, exit, keyAt, trail, walker, walls } from "./draw.ts";
import { EXIT, START, WAYS, ahead, same, step, type State } from "./model.ts";

export const SHORTEST = 18;
export const FIRST: State = { cell: START, key: false };

export function mazeSvg(route: readonly State[]): string {
  const now = route.at(-1)!;
  const done = same(now.cell, EXIT);
  const next = done ? [] : WAYS.flatMap((w) => ahead(now, w));
  return `${walls()}${begin()}${exit()}${door(now.key)}${trail(route, 3)}${now.key ? "" : keyAt()}${dots(next)}${walker(now)}`;
}

export function statusHtml(route: readonly State[]): string {
  const now = route.at(-1)!;
  const n = route.length - 1;
  const count = `<b class="km-count">${n} ${n === 1 ? "step" : "steps"}</b>`;
  if (same(now.cell, EXIT)) return `${count} ${n === SHORTEST ? "You are out, and there is no shorter way." : "You are out. There is a shorter way."}`;
  const open = WAYS.filter((w) => step(now, w)).join(", ");
  return `${count} ${now.key ? "You have the key." : "The door is locked."}<span class="km-aside"> Open: ${open}.</span>`;
}

export function renderWalk(): string {
  return `<div class="km-maze" data-part="maze" role="application" aria-label="Maze. The arrow keys walk. The key is down the corridor to the left, the exit is below the start, behind the door."><svg viewBox="0 0 ${W} ${H}" aria-hidden="true" data-part="svg">${mazeSvg([FIRST])}</svg></div>
<div class="km-side"><p data-part="status" aria-live="polite">${statusHtml([FIRST])}</p><p class="km-how" data-part="how">Tap a dot, or use the arrow keys.</p><button type="button" name="again" disabled>Start again</button></div>`;
}
