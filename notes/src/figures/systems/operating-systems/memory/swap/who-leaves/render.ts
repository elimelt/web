// Markup: a program's pages laid out by where they are, all to one scale, and
// what crosses to and from the disk in a round.

import { CODE, MOST, moves, type Place, ROOM, run, size, START, type State } from "./model.ts";

/** MB across the full width of the page bars. */
const WIDE = CODE + 2 * MOST;
export const PLACES: [Place, string][] = [
  ["none", "no swap"],
  ["disk", "swap on the disk"],
  ["zram", "zram"],
  ["zswap", "zswap, then the disk"],
];

type Kind = "code" | "busy" | "idle" | "pool";
const NAMES: Record<Kind, string> = { code: "code", busy: "in use", idle: "idle", pool: "compressed" };
const pct = (mb: number, of: number): string => `${((100 * mb) / of).toFixed(2)}%`;

function bar(parts: [Kind, number][], cls = ""): string {
  const items = parts
    .filter(([, mb]) => mb >= 1)
    .map(([kind, mb]) => `<i class="wl-${kind}" style="width:${pct(mb, WIDE)}">${mb >= (kind === "pool" ? 60 : 40) ? `<span>${NAMES[kind]}</span>` : ""}</i>`)
    .join("");
  return `<div class="wl-bar ${cls}">${items}</div>`;
}

/** The parts were measured one after another, and add up to as much as 131 MB. Drawn, they stay inside the frame. */
function fit(parts: [Kind, number][]): [Kind, number][] {
  const sum = parts.reduce((all, [, mb]) => all + mb, 0);
  return sum > ROOM ? parts.map(([kind, mb]) => [kind, (mb * ROOM) / sum]) : parts;
}

const row = (name: string, body: string, note = ""): string => `<div class="wl-row"><p>${name}${note && ` <span>${note}</span>`}</p>${body}</div>`;

export function barsHtml(s: State): string {
  const r = run(s);
  const all = row("The program", bar([["code", CODE], ["busy", s.busy], ["idle", s.idle]]), `${size(s)} MB`);
  if (r.killed) return `${all}${row("In memory", `<div class="wl-bar wl-frame"></div>`, "killed")}${row("Evicted", `<div class="wl-bar"></div>`)}`;
  const memory = row("In memory", `<div class="wl-bar wl-frame">${bar(fit([["code", r.code], ["busy", r.busy], ["idle", r.idle], ["pool", r.pool]]))}</div>`, r.pool ? `${r.pool} MB of it compressed pages` : "");
  const out: [Kind, number][] = [["code", CODE - r.code], ["busy", s.busy - r.busy], ["idle", s.idle - r.idle]];
  // Pages of code are dropped, not compressed. The pool can hold copies of pages that came back, so no MB where all are compressed.
  const gone = s.busy + s.idle - r.busy - r.idle;
  const where = { none: "", disk: gone < 1 ? "" : `${r.code < CODE ? "code dropped, " : ""}${gone} MB on the disk`, zram: keptNote(gone, gone, CODE - r.code), zswap: r.kept === undefined ? "" : keptNote(r.kept, gone, CODE - r.code) }[s.place];
  return `${all}${memory}${row("Evicted", bar(out, "wl-out"), where)}`;
}

function keptNote(kept: number, gone: number, code: number): string {
  const disk = Math.max(0, gone - kept);
  if (gone < 1) return "";
  if (disk < 2) return code < 1 ? "compressed in memory" : "code dropped, the rest compressed in memory";
  return `${kept ? `${kept} MB compressed in memory, ` : ""}${disk} MB on the disk`;
}

/** MB across the full width of the move bars. */
const FAR = 750;
const move = (name: string, mb: number, cls: string): string => {
  const shown = mb < 0.5 ? "0" : mb < 10 ? mb.toFixed(mb < 1 ? 1 : 0) : Math.round(mb).toLocaleString("en-US");
  return `<li><span>${name}</span><div><i class="${cls}${mb > FAR ? " wl-over" : ""}" style="width:${pct(Math.min(mb, FAR), FAR)}"></i><b>${shown} MB</b></div></li>`;
};

export function movesHtml(s: State): string {
  if (run(s).killed) return `<p class="wl-dead">The kernel could not reclaim enough memory and killed the program.</p>`;
  const m = moves(s);
  return `<ul>${move("read from the disk", m.read, "wl-disk")}${move("written to the disk", m.write, "wl-disk")}${move("(de)compressed", m.memory, "wl-pool")}</ul>`;
}

export function label(s: State): string {
  const r = run(s);
  const place = PLACES.find(([p]) => p === s.place)![1];
  const what = `${CODE} MB of code, ${s.busy} MB in use, ${s.idle} MB idle, ${ROOM} MB of memory, anonymous pages can go to: ${place}.`;
  if (r.killed) return `${what} Killed.`;
  const m = moves(s);
  return `${what} Each round reads ${Math.round(m.read)} MB from the disk and writes ${Math.round(m.write)} MB.`;
}

const slider = (name: string, text: string, value: number, min: number): string =>
  `<label class="wl-slide"><span>${text} <output data-part="${name}-out">${value} MB</output></span><input type="range" name="${name}" min="${min}" max="${MOST}" step="24" value="${value}" aria-label="${text}, in MB" disabled></label>`;

export function render(): string {
  const s = START;
  return `<fieldset class="wl-places"><legend>Anonymous pages can go to</legend>${PLACES.map(([p, name]) => `<label><input type="radio" name="place" value="${p}"${p === s.place ? " checked" : ""} disabled><span>${name}</span></label>`).join("")}</fieldset>
<div class="wl-slides">${slider("idle", "Idle memory", s.idle, 0)}${slider("busy", "Memory in use", s.busy, 24)}</div>
<label class="wl-check"><input type="checkbox" name="random" disabled><span>the anonymous pages can't be compressed</span></label>
<p class="wl-key">${(Object.keys(NAMES) as Kind[]).map((k) => `<span><i class="wl-${k}"></i>${NAMES[k]}</span>`).join("")}<span><i class="wl-k-frame"></i>${ROOM} MB of memory</span></p>
<div class="wl-bars" data-part="bars" role="img" aria-label="${label(s)}">${barsHtml(s)}</div>
<div class="wl-moves"><p>Per round</p><div data-part="moves" aria-live="polite">${movesHtml(s)}</div></div>`;
}
