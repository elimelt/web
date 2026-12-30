// Markup for one prompt's move: a row per layer, time to the right. The same
// strings are built at build time and in the browser.

import { MEASURED, gigabits, production, schedule, wait } from "./model.ts";
import type { Span } from "./model.ts";

/** Milliseconds across the drawing: the slowest wire just fits. */
const SPAN = 2300;
/** Slider steps, 12 to each doubling of the wire's speed. */
export const MAX = 72;
const SLOWEST = 3.125;
export const speedAt = (step: number): number => SLOWEST * 2 ** (step / 12);
export const stepOf = (speed: number): number => Math.round(12 * Math.log2(speed / SLOWEST));
/** One 100 Gb/s card. */
export const START = 12.5;

const L = MEASURED.layers;
const pct = (ms: number): string => `${((ms / SPAN) * 100).toFixed(2)}%`;
const time = (ms: number): string => (ms < 10 ? ms.toFixed(1) : Math.round(ms).toLocaleString("en-US"));
export const speedText = (s: number): string => `${Math.round(gigabits(s)).toLocaleString("en-US")} Gb/s`;

const stairs = (spans: Span[], cls: string): string =>
  spans.map(([a, b], i) => `<i class="${cls}" style="top:${((i / L) * 100).toFixed(2)}%;left:${pct(a)};width:${pct(b - a)}"></i>`).join("");

export function drawing(speed: number): string {
  const layer = schedule(MEASURED, speed, true);
  const whole = schedule(MEASURED, speed, false);
  const label = (span: Span[], what: string, cls: string) => {
    // Beside the stairs, at the height of the words' lower edge.
    const [, to] = span[Math.ceil(L * 0.11)];
    return `<span class="op-label ${cls}" style="left:calc(${pct(to)} + 0.45rem)">${what}</span>`;
  };
  return `${stairs(layer.compute, "op-read")}${stairs(layer.send, "op-layer")}${stairs(whole.send, "op-whole")}<span class="op-label op-t-read">reading</span>${label(layer.send, "by layer", "op-t-layer")}${label(whole.send, "whole", "op-t-whole")}`;
}

const row = (what: string, cls: string, ms: number): string =>
  `<div class="op-row"><span class="op-wait" style="width:${pct(MEASURED.prefill)}">${what} <b>${time(ms)} ms</b></span><i class="${cls}" style="width:${pct(ms)}"></i></div>`;

export const waits = (speed: number): string =>
  `${row("Whole:", "op-whole", wait(MEASURED, speed, false))}${row("By layer:", "op-layer", wait(MEASURED, speed, true))}`;

/** What a screen reader hears as the slider moves. */
export const spoken = (speed: number): string =>
  `${speedText(speed)}: sent whole, ${time(wait(MEASURED, speed, false))} ms of waiting; by layer, ${time(wait(MEASURED, speed, true))} ms`;

export function render(): string {
  const cards: [string, number][] = [["25 Gb/s", 3.125], ["100", 12.5], ["400", 50], ["8 × 200", 200]];
  const ticks = cards.map(([name, s]) => `<small style="left:${((stepOf(s) / MAX) * 100).toFixed(1)}%">${name}</small>`).join("");
  const made = `<small style="left:${((12 * Math.log2(production(MEASURED) / SLOWEST)) / MAX * 100).toFixed(1)}%">↑ reading makes ${Math.round(gigabits(production(MEASURED)))} Gb/s of K,V</small>`;
  const axis = [0, 500, 1000, 1500, 2000].map((ms) => `<small style="left:${pct(ms)}">${ms ? `${ms / 1000} s` : "0"}</small>`).join("");
  return `<label class="op-slider"><span>Speed of the wire <output name="speed">${speedText(START)}</output></span><input type="range" name="step" min="0" max="${MAX}" step="1" value="${stepOf(START)}" aria-label="Speed of the wire" aria-valuetext="${spoken(START)}" disabled><span class="op-ticks" aria-hidden="true">${ticks}</span><span class="op-made" aria-hidden="true">${made}</span></label>
<div class="op-plot"><span class="op-mark" style="left:0">layer 1</span><span class="op-mark op-mid" style="left:${pct(MEASURED.prefill)}">reading ends</span><div class="op-end" style="left:${pct(MEASURED.prefill)}"></div>
<div class="op-stairs" data-part="stairs">${drawing(START)}</div><span class="op-mark op-last">layer 36</span>
<p class="op-head">Wait after reading</p>
<div data-part="waits">${waits(START)}</div>
<div class="op-axis" aria-hidden="true">${axis}</div></div>
<p class="op-foot">Time since reading began</p>`;
}
