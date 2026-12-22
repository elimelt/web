// Markup for the workqueue figure. The reader plays the informer and two
// workers: each key's row has the button that delivers an event for it, each
// worker's card has Get and, while it holds a key, Succeed and Fail, and the
// delaying queue's row has the clock. The state rows show the queue, the dirty
// and processing sets and the delaying queue after every call. The build
// renders the opening state with every control disabled; the client redraws
// the same parts from these functions.

import { esc, num } from "../../shared/format";
import { KEYS, labInitial, type Lab } from "./model";

export interface Props {
  caption?: unknown;
}

const chip = (it: string, extra = "") => `<span class="wq-item wq-item-${it === "a" ? "a" : it === "b" ? "b" : "x"}">${esc(it)}${extra}</span>`;
const none = `<span class="wq-none">empty</span>`;
const fmt = (ms: number) => (Number.isInteger(ms) ? String(ms) : num(ms, 1));
const off = (live: boolean, enabled: boolean) => (live && enabled ? "" : " disabled");

/** One row per key: the informer's button and what happened to the key. */
export function keysHtml(lab: Lab, live: boolean): string {
  const head = `<span class="wq-kh">Key</span><span class="wq-kh">Informer</span><span class="wq-kh">Events</span><span class="wq-kh">Reconciles</span><span class="wq-kh">Failures</span><span class="wq-kh">Next retry</span>`;
  const rows = KEYS.map((k) => {
    const n = lab.q.numRequeues(k);
    return `${chip(k)}<span><button type="button" name="event" value="${k}" aria-label="Event for ${k}"${off(live, true)}>Event</button></span><span class="wq-num">${lab.events[k]}</span><span class="wq-num">${lab.reconciles[k]}</span><span class="wq-num">${n}</span><span class="wq-num">${fmt(lab.nextBackoff(k))} ms</span>`;
  }).join("");
  return head + rows;
}

/** One card per worker: what it holds and the calls it can make. */
export function workersHtml(lab: Lab, live: boolean): string {
  return lab.workers
    .map((w, i) => {
      const status = w.item ? `reconciling ${chip(w.item)}` : w.blocked ? `blocked in Get` : "idle";
      const busy = w.item !== null;
      return `<div class="wq-worker${busy ? " wq-busy" : ""}${w.blocked ? " wq-blocked" : ""}"><span class="wq-wname">Worker ${i + 1}</span><span class="wq-wstatus">${status}</span><span class="wq-wbuttons"><button type="button" name="get" value="${i}"${off(live, !busy && !w.blocked)}>Get</button><button type="button" name="succeed" value="${i}"${off(live, busy)}>Succeed</button><button type="button" name="fail" value="${i}"${off(live, busy)}>Fail</button></span></div>`;
    })
    .join("");
}

function row(label: string, body: string, cls = "", tail = ""): string {
  return `<div class="wq-row ${cls}"><span class="wq-label">${label}</span><span class="wq-cells">${body}</span>${tail}</div>`;
}

export function stateHtml(lab: Lab, live: boolean): string {
  const q = lab.q;
  const queue = q.queue.length ? q.queue.map((it, i) => chip(it, i === 0 ? `<small>head</small>` : "")).join(`<span class="wq-arrow" aria-hidden="true">‹</span>`) : none;
  const dirty = q.dirty.size ? [...q.dirty].sort().map((it) => chip(it)).join("") : none;
  const proc = q.processing.size ? [...q.processing].sort().map((it) => chip(it)).join("") : none;
  const waiting = [...q.waiting.entries()].sort((a, b) => a[1].readyAt - b[1].readyAt);
  const delayed = waiting.length ? waiting.map(([it, w]) => chip(it, `<small>at ${fmt(w.readyAt)} ms</small>`)).join("") : none;
  const next = lab.nextTimer();
  const clock = `<span class="wq-clock"><span class="wq-now">t = <b>${fmt(q.now)}</b> ms</span><button type="button" name="advance" value="5"${off(live, true)}>+5 ms</button><button type="button" name="next-timer"${off(live, next !== null)}>${next === null ? "Next timer" : `Next timer (+${fmt(next)} ms)`}</button></span>`;
  return row("Queue", queue, "wq-row-queue") + row("Dirty set", dirty) + row("Processing set", proc) + row("Delaying queue", delayed, "wq-row-delay", clock);
}

export function tallyText(lab: Lab): string {
  const ev = KEYS.reduce((n, k) => n + lab.events[k], 0);
  const rc = KEYS.reduce((n, k) => n + lab.reconciles[k], 0);
  return `${ev} event${ev === 1 ? "" : "s"} delivered, ${rc} reconcile${rc === 1 ? "" : "s"} started, ${lab.timerAdds} add${lab.timerAdds === 1 ? "" : "s"} from timers. Token bucket: ${num(lab.q.bucket.available(lab.q.now), 0)} of 100.`;
}

export function defaultCaption(): string {
  return "The client-go workqueue (v0.38.0) computed in the page: Add, Get and Done on the queue with its dirty and processing sets, AddRateLimited through the delaying queue, and the default controller rate limiter (the larger of a per-item backoff of 5 ms doubling to 1000 s and a 10 per second token bucket with a burst of 100). Succeed calls Forget and Done; Fail calls AddRateLimited and Done. Time moves only with the clock buttons. A worker that calls Get on an empty queue blocks until the next Add. The queue's code reproduces scripts recorded from the real client-go queue with a fake clock.";
}

export function render(props: Props = {}): string {
  const lab = labInitial();
  const caption = typeof props.caption === "string" && props.caption ? props.caption : defaultCaption();
  return `<figure class="wq" aria-label="Workqueue with an informer and two workers">
<div class="wq-top">
<div class="wq-keys" data-part="keys">${keysHtml(lab, false)}</div>
<div class="wq-workers" data-part="workers">${workersHtml(lab, false)}</div>
</div>
<div class="wq-state" data-part="state">${stateHtml(lab, false)}</div>
<p class="wq-tally" data-part="tally">${tallyText(lab)}</p>
<div class="wq-foot"><p class="wq-event" data-part="event" aria-live="polite">${esc(lab.text)}</p><button type="button" name="reset" disabled>Reset</button></div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
