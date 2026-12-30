// Markup of the records (the list as arrows, the pid table as slots) and, in
// the same columns, what each reader of them finds.

import { count } from "#lib/format.ts";
import { PLACES, SAMPLED, SAMPLES, HIDDEN, accounts, type Accounts, type State } from "./model.ts";

const UP = 76;
const DOWN = 46;
/** Where the arrow of place `from` leaves and lands, in percent of the width. */
const leaves = (from: number) => from * 20 + 14;
const lands = (from: number, to: number) => to * 20 + 4 + from * 1.6;

const place = (i: number) => (i === 0 ? "the start" : i === 1 ? "the other 43" : `${PLACES[i].pid} ${PLACES[i].name}`);

/** Arrows to the right, and to themselves, run over the row; arrows to the left run under it. */
function arrows(state: State, followed: Set<number>, over: boolean): string {
  const tall = over ? UP : DOWN;
  return state.aim
    .map((to, from) => {
      if (to >= from !== over) return "";
      const x = leaves(from);
      const y = lands(from, to);
      const bend = over ? tall - Math.min(tall * 1.28, 30 + 19 * (to - from)) : Math.min(tall * 1.25, 22 + 10 * (from - to));
      const base = over ? tall : 0;
      const spread = to === from ? 5 : 0;
      return `<path class="${followed.has(from) ? "va-on" : "va-off"}" d="M${x} ${base}C${x + spread} ${bend} ${y - spread} ${bend} ${y} ${base}"/>`;
    })
    .join("");
}

const heads = (state: State, over: boolean, live: boolean): string =>
  state.aim
    .map((to, from) =>
      to >= from !== over
        ? ""
        : `<i class="va-head" role="slider"${live ? ' tabindex="0"' : ""} data-from="${from}" style="left:${lands(from, to)}%" aria-label="Next process after ${place(from)}" aria-valuemin="0" aria-valuemax="4" aria-valuenow="${to}" aria-valuetext="${place(to)}"></i>`,
    )
    .join("");

function followed(state: State): Set<number> {
  const seen = new Set<number>();
  for (let i = 0; !seen.has(i); i = state.aim[i]) seen.add(i);
  return seen;
}

const cells = (each: (p: (typeof PLACES)[number], i: number) => string): string => `<div class="va-cells">${PLACES.map((p, i) => `<div>${each(p, i)}</div>`).join("")}</div>`;

const found = (pids: number[]) =>
  cells((p, i) => {
    if (!i) return "";
    if (!pids.includes(p.pid)) return '<span class="va-gone">missing</span>';
    return `<span class="va-found">${i === 1 ? "43 more" : p.name}</span>`;
  });

const most = Math.max(...SAMPLES.values());

export function bodyHtml(state: State, a: Accounts, live: boolean): string {
  const on = followed(state);
  const svg = (over: boolean) => `<svg viewBox="0 0 100 ${over ? UP : DOWN}" preserveAspectRatio="none" aria-hidden="true" focusable="false">${arrows(state, on, over)}</svg>`;
  return `<p class="va-label">The task list: each arrow is one word</p>
<div class="va-over">${svg(true)}${heads(state, true, live)}</div>
<div class="va-cells va-tasks">${PLACES.map((p, i) => `<div data-place="${i}">${i === 1 ? "<b>1–43</b>" : `<b>${p.pid}</b>`}<span>${i === 1 ? "the rest" : p.name}</span></div>`).join("")}</div>
<div class="va-under">${svg(false)}${heads(state, false, live)}</div>
<p class="va-label">The pid table: each slot is one word</p>
${cells((p, i) => {
    if (!i) return "";
    if (i === 1) return '<span class="va-slot va-fixed">1–43</span>';
    const used = state.slots[i - 2];
    return `<button type="button" class="va-slot" data-slot="${i - 2}" aria-pressed="${used}" aria-label="Slot ${p.pid}, ${used ? "in use" : "empty"}"${live ? "" : " disabled"}>${used ? p.pid : "empty"}</button>`;
  })}
<hr>
<p class="va-label">The walk from the host finds</p>
${found(a.host.pids)}
<p class="va-label"><code>ps</code> in the guest lists</p>
${found(a.ps)}
<p class="va-label">CR3 held this process's page table, in ${count(SAMPLED)} samples</p>
${cells((p, i) => {
    if (!i) return "";
    const n = SAMPLES.get(p.pid)!;
    const lost = a.missed.includes(p.pid) || (i === 1 && !a.host.pids.includes(1));
    return `<span class="va-bar${lost ? " va-lost" : ""}"><i style="width:${((100 * n) / most).toFixed(1)}%"></i></span><span class="va-n">${count(n)}</span>`;
  })}`;
}

const join = (pids: number[]) => pids.map((p) => (p === 1 ? "the other 43" : String(p))).join(pids.length === 2 ? " and " : ", ");

export function sentence(a: Accounts): string {
  const said = a.changed ? `<b>${a.changed} word${a.changed > 1 ? "s" : ""} changed.</b> ` : "<b>Nothing changed.</b> ";
  if (a.host.again !== null) return `${said}The host's walk reaches process ${a.host.again} a second time and would never finish.`;
  const count = (n: number) => `${n} process${n === 1 ? "" : "es"}`;
  const gone = [1, 50, 51, 52].filter((p) => !a.host.pids.includes(p));
  const noPs = [50, 51, 52].filter((p) => !a.ps.includes(p));
  const host = `The host finds ${count(a.host.pids.length)}${gone.length ? `, without ${join(gone)}` : ""}.`;
  const ps = noPs.length ? `<code>ps</code> lists ${a.ps.length}, without ${join(noPs)}.` : `<code>ps</code> lists all ${a.ps.length}.`;
  const tables = gone.length ? ` CR3 still held ${gone.length === 1 && gone[0] !== 1 ? "a page table" : "page tables"} that no process in the host's list owns.` : "";
  return `${said}${host} ${ps}${tables}`;
}

export function render(): string {
  const a = accounts(HIDDEN);
  return `<div data-part="body">${bodyHtml(HIDDEN, a, false)}</div>
<p class="va-said" data-part="said" aria-live="polite">${sentence(a)}</p>
<p class="va-key">Drag the round end of an arrow to change a link, or press a slot to empty or refill it.</p>`;
}
