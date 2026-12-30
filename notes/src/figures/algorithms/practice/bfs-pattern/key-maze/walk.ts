// Markup for the maze. It opens with the shortest route; the reader can trace others.

import { H, W, begin, door, dots, exit, keyAt, trail, walker, walls } from "./draw.ts";
import { EXIT, START, WAYS, ahead, same, search, step, type State } from "./model.ts";

/** The shortest route, from the search over (cell, key) pairs. */
export const ROUTE: readonly State[] = search("cell, key").route!;
export const FIRST: State = { cell: START, key: false };

export function mazeSvg(route: readonly State[]): string {
  const now = route.at(-1)!;
  const done = same(now.cell, EXIT);
  const next = done ? [] : WAYS.flatMap((w) => ahead(now, w));
  return `${walls()}${begin()}${exit()}${door(now.key)}${trail(route, 3)}${now.key && !done ? "" : keyAt()}${dots(next)}${walker(now)}`;
}

export function statusHtml(route: readonly State[]): string {
  const now = route.at(-1)!;
  const n = route.length - 1;
  const count = `<b class="km-count">${n} ${n === 1 ? "step" : "steps"}</b>`;
  if (same(now.cell, EXIT)) return `${count} ${n === ROUTE.length - 1 ? "The shortest route: to the key, back past the start, through the door." : `This route reaches the exit. The shortest has ${ROUTE.length - 1} steps.`}`;
  const open = WAYS.filter((w) => step(now, w)).join(", ");
  return `${count} ${now.key ? "The key is held and the door is open." : "The key is not held and the door is locked."}<span class="km-aside"> Possible moves: ${open}.</span>`;
}

export const howText = (route: readonly State[]): string =>
  same(route.at(-1)!.cell, EXIT) ? "Clear the route to trace another one." : "Tap a dot, or use the arrow keys.";

export function renderWalk(): string {
  return `<div class="km-maze" data-part="maze" role="application" aria-label="Maze. After “Clear the route”, the arrow keys trace a new one. The key is in the bottom left corner, the exit is below the start, behind the door."><svg viewBox="0 0 ${W} ${H}" aria-hidden="true" data-part="svg">${mazeSvg(ROUTE)}</svg></div>
<div class="km-side"><p data-part="status" aria-live="polite">${statusHtml(ROUTE)}</p><p class="km-how" data-part="how">${howText(ROUTE)}</p><button type="button" name="again" disabled>Clear the route</button></div>`;
}
