// Markup for the sliding-window stepper. The build renders the run at step 0
// (an empty window), so the page shows the input and the controls before any
// script loads; the client redraws the same parts with these functions as the
// reader steps or edits the input.

import { esc, num } from "../../shared/format";
import { needRows, presetRun, PRESETS, type Frame, type Kind, type Run } from "./model";

export interface Props {
  preset?: string;
}

const show = (v: string | number): string => (typeof v === "number" ? num(v, 0) : v === " " ? "␣" : esc(v));
const quote = (run: Run, l: number, r: number): string =>
  run.kind === "window-max" ? `[${run.items.slice(l, r + 1).map(show).join(", ")}]` : `“${run.items.slice(l, r + 1).map(show).join("")}”`;
const span = (l: number, r: number): string => `[${l}, ${r}]`;
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const ch = (run: Run, i: number): string => `<b>${show(run.items[i])}</b>`;
// Pointer names in the narration, set as variables so a lone l does not read as I.
const L = "<var>l</var>";
const R = "<var>r</var>";

/** The cells, the pointers and the best window, as a grid with one column per element. */
export function track(run: Run, step: number): string {
  const f = run.frames[step];
  const n = run.items.length;
  const need = new Set(run.kind === "min-cover" ? [...run.t] : []);
  const inDeque = new Set(f.deque);
  const cols = `style="grid-template-columns: repeat(${n}, minmax(0, 2.6rem))"`;
  const idx: string[] = [];
  const val: string[] = [];
  const aux: string[] = [];
  const ptr: string[] = [];
  const best: string[] = [];
  for (let i = 0; i < n; i++) {
    const inside = i >= f.l && i <= f.r;
    const cls = ["swin-cell"];
    if (inside) cls.push("swin-in");
    if (f.move === "r" && f.index === i) cls.push("swin-enter");
    if (f.move === "l" && f.index === i) cls.push("swin-leave");
    if (need.has(run.items[i] as string)) cls.push("swin-need");
    if (run.kind === "window-max" && inDeque.has(i)) cls.push(i === f.deque[0] ? "swin-front" : "swin-dq");
    if (run.kind === "window-max" && (f.popped.includes(i) || f.expired === i)) cls.push("swin-popped");
    if (run.kind === "longest-unique" && inside && f.counts[run.items[i] as string] > 1) cls.push("swin-dup");
    idx.push(`<span class="swin-idx">${i}</span>`);
    val.push(`<span class="${cls.join(" ")}">${show(run.items[i])}</span>`);
    if (run.kind === "window-max") {
      const j = i - run.k + 1;
      const out = j >= 0 && j < f.outputs.length ? num(f.outputs[j], 0) : "";
      aux.push(`<span class="swin-aux${out && j === f.outputs.length - 1 && f.move === "r" && f.index === i ? " swin-new" : ""}">${out}</span>`);
    } else if (run.kind === "longest-unique") {
      const c = inside ? f.counts[run.items[i] as string] : 0;
      aux.push(`<span class="swin-aux${c > 1 ? " swin-bad" : ""}">${inside ? c : ""}</span>`);
    }
    const marks = [i === f.l ? "l" : "", i === f.r ? "r" : ""].filter(Boolean).join(" ");
    ptr.push(`<span class="swin-ptr">${marks}</span>`);
    const b = f.best && i >= f.best.l && i <= f.best.r;
    const edge = b ? `${i === f.best!.l ? " swin-best-l" : ""}${i === f.best!.r ? " swin-best-r" : ""}` : "";
    best.push(`<span class="swin-bestcell${b ? " swin-best" : ""}${edge}"></span>`);
  }
  const auxLabel = run.kind === "window-max" ? "max" : run.kind === "longest-unique" ? "count" : "";
  const rows = [
    `<div class="swin-row swin-row-idx" ${cols} aria-hidden="true">${idx.join("")}</div>`,
    `<div class="swin-row swin-row-val" ${cols}>${val.join("")}</div>`,
    auxLabel ? `<div class="swin-row swin-row-aux" ${cols}>${aux.join("")}</div>` : "",
    `<div class="swin-row swin-row-ptr" ${cols} aria-hidden="true">${ptr.join("")}</div>`,
    run.kind === "window-max" ? "" : `<div class="swin-row swin-row-best" ${cols} aria-hidden="true">${best.join("")}</div>`,
  ];
  return `<div class="swin-track" role="img" aria-label="${esc(ariaTrack(run, f))}">${rows.join("")}</div>`;
}

function ariaTrack(run: Run, f: Frame): string {
  const win = f.r < f.l ? "The window is empty." : `The window is ${span(f.l, f.r)}, ${quote(run, f.l, f.r).replace(/<[^>]+>/g, "")}.`;
  if (run.kind === "window-max") return `${run.items.length} values, k = ${run.k}. ${win} Deque holds indices ${f.deque.join(", ") || "none"}.`;
  const best = f.best ? ` Best so far ${span(f.best.l, f.best.r)}, length ${f.best.r - f.best.l + 1}.` : "";
  return `${run.items.length} characters. ${win}${best}`;
}

/** The legend under the track: one line per kind, using the same classes the cells use. */
export function legend(kind: Kind): string {
  const key = (cls: string, text: string) => `<span class="swin-key"><span class="swin-swatch ${cls}"></span><span>${text}</span></span>`;
  const common = [key("swin-in", "in the window"), key("swin-enter", "entered"), key("swin-leave", "left")];
  const note = (text: string) => `<span class="swin-key swin-key-note">${text}</span>`;
  if (kind === "window-max")
    return [
      key("swin-in", "in the window"),
      key("swin-enter", "entered"),
      key("swin-front", "deque front (the maximum)"),
      key("swin-dq", "in the deque"),
      key("swin-popped", "popped (back or front)"),
      note("Number under a cell: the maximum of the window ending there."),
    ].join("");
  if (kind === "longest-unique")
    return [...common, key("swin-dup", "repeated"), key("swin-best", "longest so far"), note("Number under a cell: that character’s count in the window.")].join("");
  return [...common, key("swin-need", "in t"), key("swin-best", "shortest so far")].join("");
}

/** The window's state on two lines: the deque, the window, or what t still needs; then the answer so far. */
export function state(run: Run, step: number): string {
  const f = run.frames[step];
  const line = (label: string, body: string) => `<div class="swin-line"><span class="swin-state-label">${label}</span>${body}</div>`;
  if (run.kind === "window-max") {
    const dq = f.deque.length ? f.deque.map((i) => `${i}`).join(", ") : "empty";
    const out = f.outputs.length ? f.outputs.map((v) => num(v, 0)).join(", ") : step === run.frames.length - 1 ? "none" : "none yet";
    return line("Deque indices, front to back:", `<span class="swin-text">${dq}</span>`) + line("Window maxima:", `<span class="swin-text">${out}</span>`);
  }
  const best = f.best ? `${quote(run, f.best.l, f.best.r)}, length ${f.best.r - f.best.l + 1}` : step === run.frames.length - 1 ? "none" : "none yet";
  if (run.kind === "longest-unique") {
    const win = f.r < f.l ? "empty" : `${span(f.l, f.r)} ${quote(run, f.l, f.r)}`;
    return line("Window:", `<span class="swin-text">${win}</span>`) + line("Longest:", `<span class="swin-text">${best}</span>`);
  }
  const rows = needRows(run.t, f.counts).map(
    (row) => `<span class="swin-chip${row.have >= row.need ? " swin-chip-ok" : ""}">${show(row.c)} ${Math.min(row.have, row.need)}/${row.need}</span>`,
  );
  return line("t needs:", `${rows.join("")}<span class="swin-chip${f.missing === 0 ? " swin-chip-ok" : ""}">missing ${f.missing}</span>`) + line("Shortest:", `<span class="swin-text">${best}</span>`);
}

/** Why this move happened, in one or two sentences. */
export function narration(run: Run, step: number): string {
  const f = run.frames[step];
  const last = step === run.frames.length - 1;
  if (run.kind === "window-max") {
    if (f.move === "start") return `The deque is empty. Each step moves ${R} one place; once ${R} ≥ k − 1 = ${run.k - 1}, the window holds k = ${run.k} ${run.k === 1 ? "value" : "values"} and its maximum sits at the deque's front.`;
    const parts: string[] = [`${R} = ${f.r} adds ${ch(run, f.r)}.`];
    if (f.popped.length) {
      const who = f.popped.slice().reverse();
      const names = who.length === 1 ? `Index ${who[0]} leaves` : `Indices ${who.slice(0, -1).join(", ")} and ${who[who.length - 1]} leave`;
      const one = who.length === 1;
      parts.push(`${names} the back: ${one ? "its value is" : "their values are"} ≤ ${num(run.items[f.r] as number, 0)}, so ${one ? "it" : "they"} can never be a window maximum again.`);
    }
    if (f.expired >= 0) parts.push(`Index ${f.expired} is no longer in the window, so it leaves the front.`);
    if (f.r >= run.k - 1) parts.push(`The maximum of ${span(f.l, f.r)} is the front value, ${num(run.items[f.deque[0]] as number, 0)}.`);
    else parts.push(`The window is not full yet.`);
    if (last) parts.push(`Done: ${plural(f.outputs.length, "window")}.`);
    return parts.join(" ");
  }
  if (run.kind === "longest-unique") {
    if (f.move === "start") return `The window is empty. ${R} adds one character per step; whenever the new character is already in the window, ${L} advances until it is not.`;
    const len = f.r - f.l + 1;
    let text: string;
    if (f.move === "r") {
      text = f.valid
        ? `${R} = ${f.r} adds ${ch(run, f.r)}, which is not yet in the window. ${span(f.l, f.r)} has no repeat, length ${len}.`
        : `${R} = ${f.r} adds ${ch(run, f.r)}, which the window already holds, so ${L} must advance.`;
    } else {
      text = f.valid
        ? `${L} moves past ${ch(run, f.index)} at index ${f.index}. ${span(f.l, f.r)} has no repeat again, length ${len}.`
        : `${L} moves past ${ch(run, f.index)} at index ${f.index}; ${ch(run, f.r)} still appears twice.`;
    }
    if (f.improved) text += ` New longest.`;
    if (last) text += ` Done: the longest window has length ${f.best!.r - f.best!.l + 1}.`;
    return text;
  }
  if (f.move === "start") return `The window is empty and misses all ${plural([...run.t].length, "character")} of t. ${R} advances until the window covers t; then ${L} advances while it still does.`;
  const len = f.r - f.l + 1;
  let text: string;
  const c = run.items[f.index] as string;
  const needed = run.t.includes(c);
  if (f.move === "r") {
    if (f.valid) text = `${R} = ${f.r} adds ${ch(run, f.r)}. The window ${span(f.l, f.r)} now covers t, length ${len}; ${L} advances to look for a shorter one.`;
    else text = `${R} = ${f.r} adds ${ch(run, f.r)}${needed ? "" : ", which t does not need"}. Still missing ${f.missing}${last ? "" : `, so ${R} advances`}.`;
  } else if (f.valid) {
    text = `${L} drops ${ch(run, f.index)}, ${needed ? "a spare copy" : "which t does not need"}. ${span(f.l, f.r)} still covers t, length ${len}.`;
  } else {
    text = `${L} drops ${ch(run, f.index)}, which t needs. The window misses it, so ${last ? `the run ends: ${R} is at the end of the string` : `${R} advances`}.`;
  }
  if (f.improved) text += ` New shortest.`;
  if (last) text += f.best ? ` Done: the shortest window has length ${f.best.r - f.best.l + 1}.` : ` Done: no window covers t.`;
  return text;
}

/** Pointer moves so far against the brute force's element visits. */
export function stats(run: Run, step: number): string {
  const f = run.frames[step];
  const n = run.items.length;
  if (run.kind === "window-max") {
    let pops = 0;
    for (const g of run.frames.slice(1, step + 1)) pops += g.popped.length + (g.expired >= 0 ? 1 : 0);
    return `Deque pushes ${f.movesR}, pops ${pops}; each index is pushed once and popped at most once. Scanning every window in full reads k(n − k + 1) = ${run.brute} values.`;
  }
  return `Pointer moves so far: r ${f.movesR}, l ${f.movesL}, at most 2n = ${2 * n} in all. Brute force on this input: ${run.brute} element visits.`;
}

export function stepLabel(run: Run, step: number): string {
  return `${step} / ${run.frames.length - 1}`;
}

export function render(props: Props = {}): string {
  const { preset, run } = presetRun(props.preset);
  const kind = preset.id;
  const seqLabel = kind === "window-max" ? "Values" : "String";
  const paramField =
    kind === "longest-unique"
      ? ""
      : `<label class="swin-field swin-field-param">${kind === "window-max" ? "k" : "t"} <input type="text" name="param" value="${esc(preset.param)}" size="${kind === "window-max" ? 3 : 7}" spellcheck="false" autocomplete="off" disabled></label>`;
  return `<figure class="swin" data-preset="${kind}">
<form class="swin-controls" autocomplete="off">
<label class="swin-field swin-field-seq">${seqLabel} <input type="text" name="seq" value="${esc(preset.seq)}" spellcheck="false" autocomplete="off" disabled></label>
${paramField}
<button type="button" name="reset" disabled>Reset</button>
</form>
<p class="swin-error" data-part="error" aria-live="polite"></p>
<div class="swin-trackwrap" data-part="track">${track(run, 0)}</div>
<div class="swin-legend">${legend(kind)}</div>
<div class="swin-state" data-part="state">${state(run, 0)}</div>
<div class="swin-steps">
<button type="button" name="first" aria-label="Back to the start" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous step" disabled>◀</button>
<button type="button" name="play" disabled>Play</button>
<button type="button" name="next" aria-label="Next step" disabled>▶</button>
<button type="button" name="last" aria-label="Finish the run" disabled>⏭</button>
<output name="step">${stepLabel(run, 0)}</output>
</div>
<p class="swin-narration" data-part="narration" aria-live="polite">${narration(run, 0)}</p>
<p class="swin-stats" data-part="stats">${stats(run, 0)}</p>
<figcaption>${esc(preset.name)}, run in the browser one pointer move at a time. Edit the input to replay the algorithm on it.</figcaption>
</figure>`;
}

export { PRESETS };
