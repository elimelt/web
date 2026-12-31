// Markup for the unmap: the five steps to put in order, and beside them one
// run of that order, time going down. A blue bar lasts as long as something
// still leads to the frame; the tinted rows are those after the frame has a
// new owner. A bad order is one where blue reaches into the tint.

import { FIRST, START, cause, check, type Act, type Event, type State, type Step, type Verdict } from "./model.ts";

export const NAMES: Record<Step, string> = {
  clear: "Clear the table entry",
  flush: "Drop core 0’s copy",
  send: "Interrupt core 1",
  wait: "Wait for its answer",
  free: "Free the frame",
};

const CORE0: Record<Act, string> = {
  clear: "clears the entry",
  flush: "drops its copy",
  send: "interrupts core 1",
  wait: "has the answer",
  free: "frees the frame",
  reload: "reads the entry again",
  use: "writes to the new owner’s frame",
  answer: "",
};

export const stepLabel = (order: readonly Step[], i: number): string => `${NAMES[order[i]]}, step ${i + 1} of ${order.length}. Arrow keys move it.`;

export function stepsHtml(order: readonly Step[], live: boolean): string {
  return order
    .map((s, i) => `<li data-id="${s}"${live ? ` tabindex="0" role="button" aria-label="${stepLabel(order, i)}"` : ""}><span>${NAMES[s]}</span><i aria-hidden="true"></i></li>`)
    .join("");
}

function words(e: Event, before: Event[], safe: boolean): string {
  if (e.core === 0) return e.act === "wait" && !before.some((x) => x.act === "send") ? "has nothing to wait for" : CORE0[e.act];
  if (e.act === "answer") return "drops its copy, answers";
  if (e.act === "reload") return "reads the entry again";
  return safe ? "still writes to the page" : "writes to the new owner’s frame";
}

const bar = (on: boolean, bad = false) => `<b class="${on ? "uo-on" : ""}${bad ? " uo-hit" : ""}"></b>`;

function row(s: State, left: string, right: string, cls = "", hit: 0 | 1 | null = null): string {
  const viaEntry = hit === 1 && !s.copy1;
  return `<div class="uo-row${s.reused ? " uo-theirs" : ""}${cls}"><span class="uo-left">${left}</span>${bar(s.copy0, hit === 0)}${bar(s.entry, viaEntry)}${bar(s.copy1, hit === 1 && !viaEntry)}<span class="uo-right">${right}</span></div>`;
}

export function runHtml(v: Verdict): string {
  const rows = v.run.map((e, i) => {
    const text = words(e, v.run.slice(0, i), v.safe);
    const bad = e.act === "use" && !v.safe;
    const right = e.core === 1 ? text : e.act === "free" ? '<em>new owner now</em>' : "";
    return row(e.after, e.core === 0 ? text : "", right, bad ? " uo-bad" : "", bad ? e.core : null);
  });
  const head = `<div class="uo-row uo-head"><span class="uo-left">core 0</span><span>copy</span><span>entry</span><span>copy</span><span class="uo-right">core 1</span></div>`;
  return head + row(START, "", "") + rows.join("");
}

export function statusHtml(v: Verdict): string {
  if (v.safe) return `<b class="uo-ok">Safe</b> for every timing of the two cores. This is one of the three safe orders out of 120.`;
  const core = v.run[v.run.length - 1].core;
  const why = {
    "never told": "Core 1 had not been interrupted when the frame got its new owner.",
    "not answered": "Core 1 had been interrupted but had not answered, and still held its copy when the frame got its new owner.",
    reloaded: `Core ${core} dropped its copy, then loaded it again from the entry still in the table.`,
    "own copy": "Core 0 still held its own copy when the frame got its new owner.",
    "entry left": "The entry was still in the table when the frame was freed, so a core without a copy can load it.",
  }[cause(v.run)];
  return `<b class="uo-no">Unsafe.</b> ${why}`;
}

export function render(): string {
  const v = check(FIRST);
  return `<div class="uo-cols"><ol class="uo-steps" data-part="steps">${stepsHtml(FIRST, false)}</ol>
<div class="uo-run" data-part="run">${runHtml(v)}</div></div>
<p class="uo-status" data-part="status" aria-live="polite">${statusHtml(v)}</p>
<p class="uo-key">Time runs from top to bottom. A blue bar lasts as long as that copy or entry still points to the frame. The tinted rows come after the frame has a new owner. Every timing of the two cores is checked. For an unsafe order, the shortest one that fails is drawn; for a safe order, one in which core 1 uses its copy until it answers.</p>`;
}
