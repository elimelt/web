// The vacuum horizon figure's markup, shared by the build and the browser:
// the updater's lane, one lane per session with draggable times, the VACUUM
// marker on the time axis, the heap page holding the row's versions, and a
// report of what VACUUM can remove.

import { esc } from "../../shared/format";
import { firstStatement, simulate, T, type Db, type Level, type Outcome, type Session } from "./model";

export interface State {
  sessions: Session[];
  vacuum: number;
}

export const LETTERS = ["A", "B", "C"];
export const VW = 520;
export const VH = 40;
export const X0 = 10;
export const DX = 5;
export const x = (t: number) => X0 + t * DX;
export const tOf = (px: number) => (px - X0) / DX;

export const initialState = (): State => ({
  sessions: [
    { level: "rr", db: "same", begin: 6, query: 10, write: null, end: 52 },
    { level: "rc", db: "same", begin: 22, query: 24, write: 60, end: 84 },
    { level: "rr", db: "other", begin: 4, query: 6, write: null, end: 96 },
  ],
  vacuum: 74,
});

const LEVEL_NAME: Record<Level, string> = { rc: "read committed", rr: "repeatable read" };
const DB_NAME: Record<Db, string> = { same: "same db", other: "other db" };

function markers(o: Outcome, vacuum: number): string {
  return `<line class="vacuum-horizon-lanes-hline" x1="${x(o.horizonTick)}" x2="${x(o.horizonTick)}" y1="0" y2="${VH}"/>` +
    `<line class="vacuum-horizon-lanes-vline" x1="${x(vacuum)}" x2="${x(vacuum)}" y1="0" y2="${VH}"/>`;
}

function handle(i: number, name: "begin" | "query" | "write" | "end", t: number, label: string): string {
  const cls = name === "begin" || name === "end" ? "is-edge" : `is-${name}`;
  const w = name === "begin" || name === "end" ? 5 : 9;
  const y = name === "begin" || name === "end" ? 8 : 11;
  const h = name === "begin" || name === "end" ? 24 : 18;
  return `<g class="vacuum-horizon-lanes-handle ${cls}" tabindex="0" role="slider" data-session="${i}" data-handle="${name}" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${T}" aria-valuenow="${t}" aria-valuetext="tick ${t}"><rect class="vacuum-horizon-lanes-hit" x="${x(t) - 10}" y="0" width="20" height="${VH}"/><rect class="vacuum-horizon-lanes-knob" x="${x(t) - w / 2}" y="${y}" width="${w}" height="${h}" rx="2"/></g>`;
}

export function laneSvg(state: State, o: Outcome, i: number): string {
  const s = state.sessions[i];
  const L = LETTERS[i];
  const first = firstStatement(s);
  let bands = `<rect class="vacuum-horizon-lanes-bar" x="${x(s.begin)}" y="12" width="${x(s.end) - x(s.begin)}" height="16"/>`;
  if (s.level === "rr") bands += `<rect class="vacuum-horizon-lanes-snap${s.db === "same" ? "" : " is-other"}" x="${x(first)}" y="12" width="${x(s.end) - x(first)}" height="8"/>`;
  if (s.write !== null) bands += `<rect class="vacuum-horizon-lanes-xid${s.db === "same" ? "" : " is-other"}" x="${x(s.write)}" y="20" width="${x(s.end) - x(s.write)}" height="8"/>`;
  const handles =
    handle(i, "begin", s.begin, `Session ${L} begins`) +
    handle(i, "query", s.query, `Session ${L} runs its first query`) +
    (s.write !== null ? handle(i, "write", s.write, `Session ${L} writes and gets a transaction id`) : "") +
    handle(i, "end", s.end, `Session ${L} ends`);
  return `${markers(o, state.vacuum)}${bands}${handles}`;
}

export function updaterSvg(state: State, o: Outcome): string {
  let marks = "";
  const fate = new Map<number, string>();
  for (const v of o.versions) {
    if (v.replacedAt === null) continue;
    fate.set(v.replacedAt, v.prunedAt !== null ? "is-pruned" : v.xmax! < o.horizon ? "is-removable" : "is-pinned");
  }
  for (let t = 4; t <= T; t += 4) {
    const u = o.updates.find((q) => q.tick === t);
    const cls = u ? fate.get(t)! : "is-later";
    marks += `<rect class="vacuum-horizon-lanes-upd ${cls}" x="${x(t) - 2.5}" y="${u && !u.hot ? 6 : 12}" width="5" height="${u && !u.hot ? 28 : 16}" rx="1"/>`;
  }
  return `${markers(o, state.vacuum)}${marks}`;
}

export function axisSvg(state: State, o: Outcome): string {
  const v = x(state.vacuum);
  return `${markers(o, state.vacuum)}<line class="vacuum-horizon-lanes-axis" x1="${x(0)}" x2="${x(T)}" y1="20" y2="20"/>` +
    `<g class="vacuum-horizon-lanes-handle is-vacuum" tabindex="0" role="slider" data-handle="vacuum" aria-label="VACUUM runs at" aria-valuemin="0" aria-valuemax="${T}" aria-valuenow="${state.vacuum}" aria-valuetext="tick ${state.vacuum}"><rect class="vacuum-horizon-lanes-hit" x="${v - 10}" y="0" width="20" height="24"/><path class="vacuum-horizon-lanes-knob" d="M${v - 7} 4H${v + 7}L${v} 20Z"/></g>`;
}

export function heap(o: Outcome): string {
  const pages: string[] = [];
  for (let p = 0; p < o.pages; p++) {
    const slots = o.versions
      .filter((v) => v.page === p && v.prunedAt === null)
      .map((v) => {
        const cls = v.xmax === null ? "is-live" : v.xmax < o.horizon ? "is-removable" : "is-pinned";
        return `<span class="vacuum-horizon-lanes-slot ${cls}">v${v.n}</span>`;
      });
    while (slots.length < 4) slots.push(`<span class="vacuum-horizon-lanes-slot is-free"></span>`);
    pages.push(`<span class="vacuum-horizon-lanes-page"><span class="vacuum-horizon-lanes-pno">page ${p}</span>${slots.join("")}</span>`);
  }
  return pages.join("");
}

export function report(state: State, o: Outcome): string {
  const h = o.holder;
  const who =
    h.kind === "next"
      ? "the next transaction id, since no session in the database holds an older one"
      : h.kind === "xid"
        ? `session ${LETTERS[h.session]}'s transaction id`
        : `the xmin of session ${LETTERS[h.session]}'s snapshot`;
  const n = o.updates.length;
  return `VACUUM at tick ${state.vacuum} uses horizon xid ${o.horizon}, ${who}. It removes <b>${o.removable}</b> dead version${o.removable === 1 ? "" : "s"}; <b>${o.pinned}</b> ${o.pinned === 1 ? "is" : "are"} dead but not removable. ` +
    `Pruning during the ${n} update${n === 1 ? "" : "s"} so far had removed ${o.pruned}; ${o.hot} update${o.hot === 1 ? " was" : "s were"} HOT and ${o.nonHot} had to put the new version on another page, which needs a new index entry.`;
}

function controls(state: State, i: number, disabled: boolean): string {
  const s = state.sessions[i];
  const d = disabled ? " disabled" : "";
  const opt = (v: string, label: string, cur: string) => `<option value="${v}"${v === cur ? " selected" : ""}>${label}</option>`;
  return `<div class="vacuum-horizon-lanes-ctl"><span class="vacuum-horizon-lanes-name">${LETTERS[i]}</span>` +
    `<select name="level" data-session="${i}" aria-label="Session ${LETTERS[i]} isolation level"${d}>${opt("rc", LEVEL_NAME.rc, s.level)}${opt("rr", LEVEL_NAME.rr, s.level)}</select>` +
    `<select name="db" data-session="${i}" aria-label="Session ${LETTERS[i]} database"${d}>${opt("same", DB_NAME.same, s.db)}${opt("other", DB_NAME.other, s.db)}</select>` +
    `<label><input type="checkbox" name="writes" data-session="${i}"${s.write !== null ? " checked" : ""}${d}> writes</label></div>`;
}

const lane = (part: string, body: string) =>
  `<svg class="vacuum-horizon-lanes-lane" data-part="${part}" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${body}</svg>`;

export function render(): string {
  const state = initialState();
  const o = simulate(state.sessions, state.vacuum);
  const sessions = state.sessions
    .map((_, i) => `<div class="vacuum-horizon-lanes-row">${controls(state, i, true)}${lane(`lane${i}`, laneSvg(state, o, i))}</div>`)
    .join("");
  return `<figure class="vacuum-horizon-lanes">
<div class="vacuum-horizon-lanes-rows" data-part="rows">
<div class="vacuum-horizon-lanes-row"><div class="vacuum-horizon-lanes-ctl"><span class="vacuum-horizon-lanes-name">U</span><span>updater, same database: one <code>UPDATE</code> of the row every 4 ticks</span></div>${lane("updater", updaterSvg(state, o))}</div>
${sessions}
<div class="vacuum-horizon-lanes-row"><div class="vacuum-horizon-lanes-ctl"><span class="vacuum-horizon-lanes-name">V</span><span>VACUUM, and time in ticks</span></div>${lane("axis", axisSvg(state, o))}<div class="vacuum-horizon-lanes-ticks" aria-hidden="true">${[0, 20, 40, 60, 80, 100].map((t) => `<span style="left:${((x(t) / VW) * 100).toFixed(2)}%">${t}</span>`).join("")}</div></div>
</div>
<div class="vacuum-horizon-lanes-key"><span><i class="is-snap"></i>snapshot held</span><span><i class="is-xid"></i>xid held</span><span><i class="is-hline"></i>horizon</span><span><i class="is-pruned"></i>pruned</span><span><i class="is-removable"></i>removable</span><span><i class="is-pinned"></i>dead, not removable</span><span><i class="is-live"></i>live</span></div>
<div class="vacuum-horizon-lanes-heap" data-part="heap" aria-label="Heap pages holding the row's versions at VACUUM">${heap(o)}</div>
<p class="vacuum-horizon-lanes-report" data-part="report" aria-live="polite">${report(state, o)}</p>
<figcaption>A simulation of PostgreSQL 16's removal horizon (<code>ComputeXidHorizons</code>) and of HOT pruning for one row whose page has room for four of its versions; a version that does not fit goes to the last page or a new one. Drag the ends of a session's bar, its first query (purple mark) or its write (orange mark), or focus one and use the arrow keys; drag the triangle to move VACUUM. A tall mark on the updater's lane is an update that could not stay on its page.</figcaption>
</figure>`;
}
