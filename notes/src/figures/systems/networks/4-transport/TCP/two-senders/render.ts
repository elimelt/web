// Markup for the two senders: one point is both rates at once, and the path
// is where they go under the chosen pair of rules.

import { LINK, LOSSES, walk, type Down, type Point, type Up } from "./model.ts";

export const SIZE = 300;
export const START: Point = [70, 12];
const f = (v: number): string => v.toFixed(1);
export const px = (v: number): number => (v / LINK) * SIZE;

export interface State {
  start: Point;
  up: Up;
  down: Down;
}
export const FIRST: State = { start: START, up: "multiply", down: "subtract" };

const dot = ([a, b]: Point, c: string, r: number): string => `<circle class="${c}" cx="${f(px(a))}" cy="${f(SIZE - px(b))}" r="${r}"/>`;

export function walkSvg(s: State): string {
  const { path, end } = walk(s.start, s.up, s.down);
  return `<path class="tw-path" clip-path="url(#tw-clip)" d="${path.map(([a, b], i) => `${i ? "L" : "M"}${f(px(a))},${f(SIZE - px(b))}`).join("")}"/>${dot(end, "tw-end", 6)}${dot(s.start, "tw-start", 7)}`;
}

/** Both shares of what is sent in the last round, which add to 100. */
export function shares(s: State): [number, number] {
  const [a, b] = walk(s.start, s.up, s.down).mean;
  const first = Math.round((a / (a + b)) * 100);
  return [first, 100 - first];
}

export function resultHtml(s: State): string {
  const [a, b] = shares(s);
  return `By the ${LOSSES}th loss, you send <b>${a}%</b> of the traffic and the stranger <b>${b}%</b>.`;
}

const radio = (name: string, value: string, words: string, on: boolean): string => `<label><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""} disabled> ${words}</label>`;

export function render(id = "tw"): string {
  const s = FIRST;
  return `<div class="tw-plot"><svg viewBox="-34 -8 342 342" data-part="svg" role="img" aria-label="Your rate across, the stranger's rate up">
<clipPath id="tw-clip"><rect width="${SIZE}" height="${SIZE + 2}"/></clipPath><path class="tw-over" d="M0,0H${SIZE}V${SIZE}Z"/><path class="tw-axis" d="M0,0V${SIZE}H${SIZE}"/><path class="tw-full" d="M0,0L${SIZE},${SIZE}"/><path class="tw-fair" d="M0,${SIZE}L${SIZE},0"/>
<text class="tw-label" transform="translate(72 72) rotate(45)" text-anchor="middle" y="-7">together they fill the link</text>
<text class="tw-label" transform="translate(${SIZE - 58} 48) rotate(-45)" text-anchor="middle" y="-7">equal shares</text>
<text class="tw-label" x="${SIZE / 2}" y="${SIZE + 24}" text-anchor="middle">your rate</text><text class="tw-label" transform="translate(-14 ${SIZE / 2}) rotate(-90)" text-anchor="middle">the stranger's rate</text>
<g data-part="walk">${walkSvg(s)}</g></svg></div>
<div class="tw-side"><fieldset><legend>While there is room, both</legend>${radio(`${id}-up`, "add", "add the same amount", s.up === "add")}${radio(`${id}-up`, "multiply", "grow by the same factor", s.up === "multiply")}</fieldset>
<fieldset><legend>After a loss, both</legend>${radio(`${id}-down`, "subtract", "subtract the same amount", s.down === "subtract")}${radio(`${id}-down`, "halve", "cut to half", s.down === "halve")}</fieldset>
<p class="tw-result" data-part="result" aria-live="polite">${resultHtml(s)}</p><p class="tw-hint">The ring is the start. Drag it anywhere.</p></div>`;
}
