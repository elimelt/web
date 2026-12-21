// Markup for the workqueue stepper: a run bar (Back, Step, Play, Reset), the
// preset's script of workqueue calls with the current one marked, the queue's
// state (FIFO queue, dirty set, processing set, delaying queue, per-item
// failure counts and reconciles started) and the step's explanation. The build
// renders the preset at its buildStep with every control disabled; the client
// redraws the same parts from these functions.

import { esc, num } from "../../shared/format";
import { PRESETS, opLabel, presetKey, run, type Snapshot } from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

const cache = new Map<string, Snapshot[]>();
export function frames(key: string): Snapshot[] {
  let f = cache.get(key);
  if (!f) {
    f = run(PRESETS[key].ops);
    cache.set(key, f);
  }
  return f;
}

const itemClass = (it: string) => `wq-item wq-item-${it === "a" ? "a" : it === "b" ? "b" : "x"}`;
const chip = (it: string, extra = "") => `<span class="${itemClass(it)}">${esc(it)}${extra}</span>`;
const none = `<span class="wq-none">empty</span>`;
const fmt = (ms: number) => (Number.isInteger(ms) ? String(ms) : num(ms, 1));

export function script(all: Snapshot[], step: number): string {
  const items = all.slice(1).map((s, i) => {
    const o = s.op!;
    const state = i + 1 < step ? "wq-past" : i + 1 === step ? "wq-current" : "wq-future";
    let tail = "";
    if (i + 1 <= step) {
      if (o.op === "get") tail = s.got ? ` → ${esc(s.got)}` : " blocks";
      if (o.op === "addRateLimited" && s.delayMs !== undefined) tail = ` → ${fmt(s.delayMs)} ms`;
    }
    const cur = i + 1 === step ? ' aria-current="step"' : "";
    return `<li class="wq-op ${state}"${cur}>${esc(opLabel(o))}${tail}</li>`;
  });
  return items.join("");
}

function row(label: string, body: string, cls = ""): string {
  return `<div class="wq-row ${cls}"><span class="wq-label">${label}</span><span class="wq-cells">${body}</span></div>`;
}

export function state(s: Snapshot): string {
  const queue = s.queue.length
    ? s.queue.map((it, i) => chip(it, i === 0 ? `<small>head</small>` : "")).join(`<span class="wq-arrow" aria-hidden="true">‹</span>`)
    : none;
  const dirty = s.dirty.length ? s.dirty.map((it) => chip(it)).join("") : none;
  const proc = s.processing.length ? s.processing.map((it) => chip(it)).join("") : none;
  const waiting = s.waiting.length ? s.waiting.map((w) => chip(w.item, `<small>at ${fmt(w.readyAt)} ms</small>`)).join("") : none;
  const items = Object.keys(s.requeues);
  const counts = items
    .map((it) => `<span class="wq-count">${chip(it)}<span>${s.handedOut[it]} reconcile${s.handedOut[it] === 1 ? "" : "s"}, ${s.requeues[it]} failure${s.requeues[it] === 1 ? "" : "s"}</span></span>`)
    .join("");
  return (
    row("Queue", queue, "wq-row-queue") +
    row("Dirty set", dirty) +
    row("Processing set", proc) +
    row("Delaying queue", waiting) +
    row("Per item", counts, "wq-row-counts")
  );
}

export function stepText(s: Snapshot, total: number): string {
  return `Step <b>${s.step}</b> of ${total} &#183; t = <b>${fmt(s.nowMs)}</b> ms &#183; bucket <b>${num(s.tokens, 0)}</b> tokens`;
}

export function defaultCaption(): string {
  return "The client-go workqueue (v0.38.0) computed in the page: Add, Get and Done on the queue with its dirty and processing sets, AddRateLimited through the delaying queue, and the default controller rate limiter (the larger of a per-item backoff of 5 ms doubling to 1000 s and a 10 per second token bucket with a burst of 100). Time moves only on the +ms steps. Each preset was replayed on the real client-go queue with a fake clock, and the page reproduces its queue order, dirty and processing sets, delays and failure counts at every step.";
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const p = PRESETS[key];
  const all = frames(key);
  const step = Math.min(p.buildStep, all.length - 1);
  const s = all[step];
  const total = all.length - 1;
  const caption = typeof props.caption === "string" && props.caption ? props.caption : defaultCaption();
  return `<figure class="wq" data-preset="${key}" data-step="${step}" aria-label="${esc(`Workqueue stepper: ${p.title}`)}">
<div class="wq-run"><span class="wq-title">${esc(p.title)}</span><span class="wq-step" data-part="step">${stepText(s, total)}</span><span class="wq-buttons"><button type="button" name="back" disabled>Back</button><button type="button" name="step" disabled>Step</button><button type="button" name="play" disabled>Play</button><button type="button" name="reset" disabled>Reset</button></span></div>
<ol class="wq-script" data-part="script" aria-label="Calls, in order">${script(all, step)}</ol>
<div class="wq-state" data-part="state">${state(s)}</div>
<p class="wq-event" data-part="event" aria-live="polite">${esc(s.text)}</p>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
