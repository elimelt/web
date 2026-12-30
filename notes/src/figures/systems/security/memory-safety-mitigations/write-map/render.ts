// Markup for the map of writes: handle's frame on top, the bytes written
// below it, then one strip per build, all on the same 73 byte offsets.

import { esc } from "#lib/format.ts";
import { BUILDS, FRAME, LAST, runs, said, why, type Build, type Mode } from "./model.ts";

export interface State { build: Build; mode: Mode; at: number }
export const START: State = { build: "distro", mode: "copy", at: 17 };

const place = (from: number, to: number): string => `left:${((from / (LAST + 1)) * 100).toFixed(3)}%;width:${(((to - from + 1) / (LAST + 1)) * 100).toFixed(3)}%`;
const strip = (build: Build, mode: Mode): string => runs(build, mode).map(([a, b, k]) => `<i class="wm-${k}" style="${place(a, b)}"></i>`).join("");
export const written = (s: State): string => `<i style="${place(s.mode === "copy" ? 0 : s.at, s.at)}"></i>`;
export const cursor = (s: State): string => place(s.at, s.at);
export const strips = (mode: Mode): Record<string, string> => Object.fromEntries(BUILDS.map((b) => [b.id, strip(b.id, mode)]));
export const label = (s: State): string => (s.mode === "copy" ? `${s.at + 1} byte${s.at ? "s" : ""}` : `byte ${s.at}`);

export function outHtml(s: State): string {
  const lines = said(s.build, s.mode, s.at);
  const end = lines.at(-1)!;
  const n = s.mode === "copy" ? s.at + 1 : s.at;
  return `<pre><b>$ ./over ${s.mode} ${n}</b>\n${lines.slice(0, -1).map(esc).join("\n")}\n<span>${end.startsWith("SIG") ? "killed by " : ""}${end}</span></pre><p><b>${BUILDS.find((b) => b.id === s.build)!.name}, ${label(s)}.</b> ${why(s.build, s.mode, s.at)}</p>`;
}

const LEGEND: [string, string][] = [
  ["wrong", "wrong role used, run ends normally"],
  ["wrong-canary", "wrong role used, then canary abort"],
  ["wrong-crash", "wrong role used, then crash"],
  ["canary", "canary abort at return"],
  ["crash", "crash"],
  ["quiet", "out of bounds, nobody noticed"],
  ["stopped", "stopped before the write"],
];

export function render(): string {
  const s = START;
  const mode = (m: Mode, words: string) => `<button type="button" name="mode" value="${m}" aria-pressed="${s.mode === m}" disabled>${words}</button>`;
  const rows = BUILDS.map((b) => `<div class="wm-row"><label><input type="radio" name="wm-build" value="${b.id}"${b.id === s.build ? " checked" : ""} disabled>${b.name}</label><div class="wm-strip" data-build="${b.id}">${strip(b.id, s.mode)}</div></div>`).join("");
  const frame = FRAME.map((f) => `<span style="${place(f.from, f.to)}">${f.name}</span>`).join("");
  return `<div class="wm-modes" role="group" aria-label="Kind of write">${mode("copy", "memcpy up to here")}${mode("index", "one byte here")}</div>
<div class="wm-map">
<div class="wm-row wm-top"><span class="wm-name">Stack from <code>name</code> up</span><div class="wm-frame">${frame}</div></div>
<div class="wm-row wm-write"><span class="wm-name" data-part="label">${label(s)}</span><div class="wm-strip"><span class="wm-bytes" data-part="bytes">${written(s)}</span><input type="range" name="at" min="0" max="${LAST}" value="${s.at}" aria-label="Offset of the last byte written" aria-valuetext="${label(s)}" disabled></div></div>
<div class="wm-rows" role="radiogroup" aria-label="Build">${rows}</div>
<div class="wm-over" aria-hidden="true"><div class="wm-cursor" data-part="cursor" style="${cursor(s)}"></div></div>
</div>
<div class="wm-out" data-part="out" aria-live="polite">${outHtml(s)}</div>
<ul class="wm-legend">${LEGEND.map(([k, words]) => `<li><i class="wm-${k}"></i>${words}</li>`).join("")}</ul>`;
}
