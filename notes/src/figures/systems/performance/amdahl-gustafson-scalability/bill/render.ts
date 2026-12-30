// Markup for the bill: cores up, seconds across, so area is core-seconds.
// Everything is placed in percent of the stage, on one scale for all states.

import { count } from "#lib/format.ts";
import { MAX_CORES, MAX_EACH, MAX_SERIAL, ONE, RECORDED, RECORDED_SERIAL, bill, type Job } from "./model.ts";

export const X_MAX = 104;
export const OPENING: Job = { cores: 64, serial: 5, each: 0, grow: "work" };
export const CROWDED: Job = { cores: 64, serial: 5, each: 0.5, grow: "work" };

const pc = (v: number): string => `${Number(v.toFixed(3))}%`;
export const x = (seconds: number): string => pc((seconds / X_MAX) * 100);
export const y = (cores: number): string => pc((cores / MAX_CORES) * 100);
const whole = (v: number): string => count(Math.round(v));
const area = (v: number): string => count(Math.round(v * 10) / 10);
const some = (v: number): string => (v < 9.95 ? v.toFixed(1) : v >= 99.95 ? whole(v) : v.toFixed(1));
const share = (part: number, total: number): string => {
  const p = (100 * part) / total;
  return part > 0 && p < 0.5 ? "&lt;1%" : `${p.toFixed(0)}%`;
};
export const coresText = (n: number): string => `${n} core${n === 1 ? "" : "s"}`;

/** Place and size of every part, as style values. */
export function places(j: Job): Record<string, Record<string, string>> {
  const b = bill(j);
  return {
    idle: { left: "0%", bottom: y(1), width: x(j.serial), height: y(j.cores - 1) },
    alone: { left: "0%", bottom: "0%", width: x(j.serial), height: y(1) },
    parallel: { left: x(j.serial), bottom: "0%", width: x(b.parallel), height: y(j.cores) },
    talk: { left: x(j.serial + b.parallel), bottom: "0%", width: x(b.talk), height: y(j.cores) },
    handle: { bottom: y(j.cores), width: x(b.time) },
  };
}
const style = (s: Record<string, string>): string => Object.entries(s).map(([k, v]) => `${k}:${v}`).join(";");

/** Where the top right corner of the box goes as cores are added. */
export function track(j: Job): string {
  const at = (n: number) => `${((bill({ ...j, cores: n }).time / X_MAX) * 1000).toFixed(1)} ${(500 - (n / MAX_CORES) * 500).toFixed(1)}`;
  const points: string[] = [];
  for (let n = 1; n <= MAX_CORES; n += n < 8 ? 0.25 : 1) points.push(at(n));
  return `M${points.join("L")}`;
}

export function headline(j: Job): string {
  const b = bill(j);
  return j.grow === "work" ? `${some(b.speedup)} times as fast` : `${some(b.speedup)} times the work`;
}

export function said(j: Job): string {
  const b = bill(j);
  return `${coresText(j.cores)}, ${headline(j)}, ${((100 * b.idle) / b.total).toFixed(0)}% idle`;
}

export function plate(j: Job): string {
  const b = bill(j);
  const row = (kind: string, words: string, size: number): string =>
    `<tr><td><i class="ab-${kind}"></i></td><td>${words}</td><td>${area(size)}</td><td>${share(size, b.total)}</td></tr>`;
  return `<b>${headline(j)}</b><span>${j.cores === 1 ? "" : `${coresText(j.cores)} for `}${some(b.time)} s</span>
<table><tbody>${row("idle", "waiting", b.idle)}${j.each ? row("talk", "coordinating", b.talking) : ""}${row("parallel", "parallel work", b.work - j.serial)}${row("alone", "serial work", j.serial)}
<tr class="ab-sum"><td></td><td>core-seconds</td><td>${area(b.total)}</td><td></td></tr></tbody></table>`;
}

export const dotsShown = (j: Job): boolean => j.serial === RECORDED_SERIAL && j.each === 0;

export function dots(j: Job): string {
  const t = RECORDED[j.grow];
  return t.map((s, i) => `<i style="left:${x((s / t[0]) * ONE)};bottom:${y(i + 1)}"></i>`).join("");
}

export function render(crowded: boolean): string {
  const j = crowded ? CROWDED : OPENING;
  const p = places(j);
  const field = (name: string, value: number, max: number, step: number, label: string): string =>
    `<input type="number" name="${name}" value="${value}" min="0" max="${max}" step="${step}" inputmode="decimal" aria-label="${label}" disabled>`;
  const grow = (value: string, words: string): string => `<button type="button" name="grow" value="${value}" aria-pressed="${value === j.grow}" disabled>${words}</button>`;
  const controls = crowded
    ? `<label>Every core loses ${field("each", j.each, MAX_EACH, 0.1, "Seconds lost for each other core")} s for each other core</label>`
    : `<span class="ab-grow" role="group" aria-label="What stays fixed as cores are added">${grow("work", "Same work")}${grow("time", "Same time")}</span>
<label>Of ${ONE} s on one core, ${field("serial", j.serial, MAX_SERIAL, 0.5, "Serial seconds")} s are serial</label>`;
  const part = (name: string): string => `<div class="ab-${name}" data-part="${name}" style="${style(p[name])}"></div>`;
  const rows = [16, 32, 48, 64].map((n) => `<span style="bottom:${y(n)}">${n}</span>`).join("");
  const ticks = [0, 25, 50, 75, 100].map((s) => `<span style="left:${x(s)}">${s}${s ? "" : " s"}</span>`).join("");
  return `<div class="ab-controls">${controls}</div>
<div class="ab-plot"><div class="ab-rows" aria-hidden="true">${rows}</div>
<div class="ab-stage" data-part="stage">
${part("idle")}${part("alone")}${part("parallel")}${part("talk")}
<svg viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" data-part="track" d="${track(j)}"/></svg>
${crowded ? "" : `<div class="ab-dots" data-part="dots">${dots(j)}</div><span class="ab-measured" data-part="measured">measured, 1 to 4 threads</span>`}
<div class="ab-plate" data-part="plate" aria-live="polite">${plate(j)}</div>
<div class="ab-handle" data-part="handle" style="${style(p.handle)}" role="slider" tabindex="0" aria-orientation="vertical" aria-label="Cores" aria-valuemin="1" aria-valuemax="${MAX_CORES}" aria-valuenow="${j.cores}" aria-valuetext="${said(j)}"><span data-part="tag">${coresText(j.cores)}</span></div>
</div><div class="ab-ticks" aria-hidden="true">${ticks}</div></div>`;
}
