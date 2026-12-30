// Markup: for each volume its rows, its files, the arrows between them and the
// space they take, all drawn from the state alone.

import { esc } from "#lib/format.ts";
import { type File, follow, free, isHeld, MAX_ROWS, MB, names, parse, run, SIZE, size, type State, start, VOLUMES, command } from "./model.ts";

/** Height of a row and of a file, in CSS pixels. */
export const H = 52;

export interface Step { command: string; error?: string }
export interface View { state: State; log: Step[]; note: string }

/** The state after some commands, separated by " ; ", from the starting tables. */
export function after(lines: string): View {
  let state = start();
  let note = "";
  const log: Step[] = [];
  for (const line of lines.split(" ; ").filter(Boolean)) {
    const op = parse(line);
    const r = run(state, op);
    ({ state, note } = r);
    log.push({ command: command(op), error: r.error });
  }
  return { state, log, note };
}

export const OPENING = "rm app.log";

const plural = (n: number): string => `${n} name${n === 1 ? "" : "s"}`;

function rowHtml(vol: number, i: number, name: string, no: string): string {
  const v = VOLUMES[vol];
  const fresh = !name;
  return `<div class="nt-row${fresh ? " nt-fresh" : ""}">
<input data-key="${vol} ${i} name" value="${esc(name)}" placeholder="name" maxlength="60" aria-label="${fresh ? `New name in ${v}` : `Name of row ${i + 1} in ${v}`}" autocomplete="off" autocapitalize="off" spellcheck="false" disabled>
<input data-key="${vol} ${i} no" value="${esc(no)}" placeholder="no." maxlength="60" aria-label="${fresh ? `File number for the new name in ${v}` : `File number of ${esc(name)}`}" autocomplete="off" autocapitalize="off" spellcheck="false" disabled>
${fresh ? "<span></span>" : `<button type="button" data-clear="${vol} ${i}" aria-label="Clear the row ${esc(name)}" disabled>×</button>`}
</div>`;
}

function fileHtml(s: State, vol: number, no: number, f: File): string {
  const n = names(s, vol, no).length;
  const held = isHeld(s, vol, no);
  const what = f.path === undefined ? size(f.size) : `<code>${esc(f.path)}</code>`;
  const link = f.path === undefined ? "" : follow(s, f.path, vol) ? "a path, " : "a path to nothing, ";
  return `<li${n ? "" : ' class="nt-nameless"'}><span><b>${no}</b> ${what}</span><small>${link}${plural(n)}${held ? ", open" : ""}</small></li>`;
}

const mid = (i: number): number => i * H + H / 2;
const curve = (y1: number, y2: number, cls: string): string => `<path class="${cls}" d="M0 ${y1}C45 ${y1} 55 ${y2} 100 ${y2}"/>`;

function arrows(s: State, vol: number, lines: number, fresh: number): string {
  const rows = s.rows[vol];
  const files = [...s.files[vol].keys()].sort((a, b) => a - b);
  const paths = rows.map((r, i) => curve(mid(i), mid(files.indexOf(r.no)), "nt-name"));
  if (vol === 0 && s.held !== null) paths.push(curve(mid(rows.length + fresh), mid(files.indexOf(s.held)), "nt-open"));
  const heads: string[] = [];
  files.forEach((no, j) => {
    const path = s.files[vol].get(no)!.path;
    const i = path === undefined ? -1 : rows.findIndex((r) => r.name === path);
    if (i < 0) return;
    paths.push(curve(mid(i) + 13, mid(j) + 13, "nt-path"));
    heads.push(`<i style="top:${mid(i) + 13}px"></i>`);
  });
  return `<div class="nt-arrows" style="height:${lines * H}px" aria-hidden="true"><svg viewBox="0 0 100 ${lines * H}" preserveAspectRatio="none">${paths.join("")}</svg>${heads.join("")}</div>`;
}

function barHtml(s: State, vol: number): string {
  const left = free(s, vol);
  const parts = [...s.files[vol]]
    .filter(([, f]) => f.path === undefined && f.size >= MB)
    .sort(([a], [b]) => a - b)
    .map(([no, f]) => {
      const bare = !names(s, vol, no).length;
      return `<span${bare ? ' class="nt-nameless"' : ""} style="width:${((f.size / SIZE) * 100).toFixed(2)}%"><b>${no}</b>${bare ? " no name" : ""}</span>`;
    });
  return `<div class="nt-bar">${parts.join("")}</div>
<p class="nt-free"><b>${size(left)}</b> free of ${size(SIZE)}</p>`;
}

export function volumeHtml(s: State, vol: number): string {
  const rows = s.rows[vol];
  const fresh = rows.length < MAX_ROWS ? 1 : 0;
  const lines = Math.max(rows.length + fresh + (vol === 0 ? 1 : 0), s.files[vol].size);
  const files = [...s.files[vol]].sort(([a], [b]) => a - b);
  const logger = s.held === null
    ? `<div class="nt-row nt-prog nt-ended"><span>logger has ended</span></div>`
    : `<div class="nt-row nt-prog"><span><b>logger</b> has open</span><output>${s.held}</output><button type="button" data-stop disabled>Stop</button></div>`;
  return `<p class="nt-head"><b>${VOLUMES[vol]}</b><span>number</span><span>files on ${VOLUMES[vol]}</span></p>
<div class="nt-map" style="--h:${H}px">
<div>${rows.map((r, i) => rowHtml(vol, i, r.name, String(r.no))).join("")}${fresh ? rowHtml(vol, rows.length, "", "") : ""}${vol === 0 ? logger : ""}</div>
${arrows(s, vol, lines, fresh)}
<ul class="nt-files">${files.map(([no, f]) => fileHtml(s, vol, no, f)).join("")}</ul>
</div>
${barHtml(s, vol)}`;
}

export const logHtml = (log: Step[]): string =>
  log.slice(-3).map((l) => `<span class="nt-line">$ ${esc(l.command)}</span>${l.error ? `<span class="nt-line nt-error">${esc(l.error)}</span>` : ""}`).join("");

export function render(): string {
  const { state, log, note } = after(OPENING);
  return `<div data-part="v0" role="group" aria-label="The volume /srv">${volumeHtml(state, 0)}</div>
<div class="nt-said"><div class="nt-log" data-part="log">${logHtml(log)}</div>
<p data-part="note" aria-live="polite">${esc(note)}</p>
<button type="button" name="again" hidden disabled>Start over</button></div>
<div data-part="v1" role="group" aria-label="The volume /mnt">${volumeHtml(state, 1)}</div>`;
}

