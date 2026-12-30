// The program's lines on the left; on the right, on the same rows, the run as
// a train timetable: rows are stations, time runs right, each name is a train.
// Across, places are percentages, so the drawing needs no measuring; down,
// they are pixels, so that rows and rails stay together.

import { ENDS, NAMES, active, calls, read, run, type End, type Line, type Op } from "./model.ts";

export const ROW = 58;
/** Steps across: the longest run and a little air. */
export const STEPS = 21;
const TOP = 36;
const LANE = 13;
export const END_AT = (end: End): number => TOP + 4 * ROW + 32 * ENDS.indexOf(end);
const HEIGHT = END_AT("count") + 22;
export const opAt = (row: number): number => TOP + (row + 1) * ROW;

const ARGS: Record<Op, string> = { filter: "(s -> s.length() == 2)", map: "(s -> s.toUpperCase())", sorted: "()" };

export interface Stop { t: number; y: number; kind: "read" | "pass" | "drop" | "hold" | "taken"; value: string }

/** For each name read, the places it stops at, in order. */
export function stops(lines: Line[], end: End): Stop[][] {
  const ops = active(lines);
  const r = run(ops, end);
  const rows = lines.flatMap((l, i) => (l.on ? [opAt(i)] : []));
  const held = r.arrivals.filter((a) => a.fate === "hold");
  // Trains that wait stand side by side; the one that leaves first is lowest.
  const leaves = [...held].sort((a, b) => (a.value < b.value ? -1 : 1));
  const out: Stop[][] = NAMES.slice(0, r.read).map(() => []);
  let t = 0;
  for (const a of r.arrivals) {
    if (!out[a.from].length) out[a.from].push({ t: ++t, y: TOP, kind: "read", value: NAMES[a.from] });
    const lane = a.fate === "hold" ? ((held.length - 1) / 2 - leaves.indexOf(a)) * LANE : 0;
    out[a.from].push({ t: ++t, y: (a.stage === ops.length ? END_AT(end) : rows[a.stage]) + lane, kind: a.fate, value: a.value });
  }
  return out;
}

const x = (t: number): string => `${((t / STEPS) * 100).toFixed(2)}%`;
const seg = (cls: string, t1: number, y1: number, t2: number, y2: number): string => `<line class="${cls}" x1="${x(t1)}" y1="${y1}" x2="${x(t2)}" y2="${y2}"/>`;

export function drawing(lines: Line[], end: End): string {
  const trains = stops(lines, end);
  const last = Math.max(0, ...trains.flat().map((s) => s.t));
  const rails = [TOP, ...lines.flatMap((l, i) => (l.on ? [opAt(i)] : [])), END_AT(end)].map((y) => seg("tt-rail", 0, y, STEPS, y)).join("");
  let tracks = "";
  let discs = "";
  for (const stopsOf of trains) {
    stopsOf.forEach((s, i) => {
      const to = stopsOf[i + 1];
      if (s.kind === "hold") tracks += seg("tt-hold", s.t, s.y, to ? to.t - 1 : last + 1, s.y);
      if (to) tracks += seg("tt-go", s.kind === "hold" ? to.t - 1 : s.t, s.y, to.t, to.y);
      discs += s.kind === "read"
        ? `<circle class="tt-pass" cx="${x(s.t)}" cy="${s.y}" r="4"/><text class="tt-name" x="${x(s.t)}" y="${s.y - 12}">${s.value}</text>`
        : `<circle class="tt-${s.kind}" cx="${x(s.t)}" cy="${s.y}" r="8"/><text class="tt-in-${s.kind}" x="${x(s.t)}" y="${s.y + 3.6}">${s.value[0]}</text>`;
      if (s.kind === "drop") discs += `<text class="tt-out" x="${x(s.t)}" y="${s.y + 22}">out</text>`;
    });
  }
  const unread = NAMES.slice(trains.length);
  const at = (i: number): number => STEPS - 1.2 - 2.1 * (unread.length - 1 - i);
  const idle = unread.map((n, i) => `<circle class="tt-idle" cx="${x(at(i))}" cy="${TOP}" r="4"/><text class="tt-name tt-off" x="${x(at(i))}" y="${TOP - 12}">${n}</text>`).join("");
  const word = unread.length ? `<text class="tt-word" x="${x((at(0) + at(unread.length - 1)) / 2)}" y="${TOP + 20}">never read</text>` : "";
  return `<svg width="100%" height="${HEIGHT}" aria-hidden="true">${rails}${tracks}${discs}${idle}${word}</svg>`;
}

export function says(lines: Line[], end: End): string {
  const ops = active(lines);
  const r = run(ops, end);
  const lambdas = (["filter", "map"] as Op[]).filter((op) => ops.includes(op)).map((op) => `<code>${op}</code> ${calls(ops, r, op)}`);
  const reads = r.read === 0 ? `The size of the list is known, so no name was read.` : r.read === NAMES.length ? "All 4 names were read." : `${r.read} of the 4 names ${r.read === 1 ? "was" : "were"} read.`;
  return `Returns <code>${r.result}</code>. ${reads}${lambdas.length ? ` Lambda calls: ${lambdas.join(", ")}.` : ""}`;
}

const grip = '<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><circle cx="2.5" cy="3" r="1.4"/><circle cx="7.5" cy="3" r="1.4"/><circle cx="2.5" cy="8" r="1.4"/><circle cx="7.5" cy="8" r="1.4"/><circle cx="2.5" cy="13" r="1.4"/><circle cx="7.5" cy="13" r="1.4"/></svg>';

export const FIRST = "filter map -sorted: findFirst";

export function render(state = FIRST): string {
  const { lines, end } = read(state);
  const ops = lines.map(({ op, on }, i) => `<div class="tt-line${on ? "" : " tt-cut"}" data-op="${op}" style="top:${opAt(i)}px"><button type="button" class="tt-grip" aria-label="Move .${op}() with the arrow keys" disabled>${grip}</button><label><input type="checkbox"${on ? " checked" : ""} disabled aria-label=".${op}()"><code>.${op}<span>${ARGS[op]}</span></code></label></div>`).join("");
  const ends = ENDS.map((e) => `<button type="button" class="tt-end" data-end="${e}" aria-pressed="${e === end}" style="top:${END_AT(e)}px" disabled><code>.${e}()</code></button>`).join("");
  return `<div class="tt-board" style="height:${HEIGHT}px"><div class="tt-code"><div class="tt-line tt-source" style="top:${TOP}px"><code>names.stream()</code></div><div data-part="ops">${ops}</div>${ends}</div><div class="tt-run" data-part="run">${drawing(lines, end)}</div></div>
<p class="tt-says" data-part="says" aria-live="polite">${says(lines, end)}</p>`;
}
