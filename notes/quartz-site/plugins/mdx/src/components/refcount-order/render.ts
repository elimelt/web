// Markup for the refcount ordering figure. The build renders the default
// order, replayed by the same model the browser runs, with the controls
// disabled; the client redraws the rows and the outcome from these
// functions after every move, toggle or drag.

import { esc } from "../../shared/format";
import { ACTOR_NAMES, DEFAULT_ORDER, def, replay, type EventId, type Holder, type Run, type Step } from "./model";

export interface State {
  order: EventId[];
  off: Set<EventId>;
  permanent: boolean;
}

export const initialState = (): State => ({ order: [...DEFAULT_ORDER], off: new Set(), permanent: false });

const MAX_HANDLES = 2;
const MAX_REFS = 4;

const HOLDER_NAMES: Record<Holder, string> = { A: "A's handle", B: "B's handle", K: "driver's pointer", OM: "object manager" };

function pips(n: number, max: number, holders: Holder[], handlesOnly: boolean, disabled: boolean): string {
  const list = handlesOnly ? holders.filter((h) => h === "A" || h === "B") : holders;
  const out: string[] = [];
  for (let i = 0; i < max; i++) {
    const h = i < n ? list[i] : undefined;
    const cls = i < n ? `rco-pip rco-pip-${(h ?? "x").toLowerCase()}` : "rco-pip rco-pip-empty";
    out.push(`<span class="${cls}"${h ? ` title="${HOLDER_NAMES[h]}"` : ""}></span>`);
  }
  if (disabled) return `<span class="rco-pips rco-pips-off">${out.join("")}</span>`;
  return `<span class="rco-pips">${out.join("")}<span class="rco-n">${n}</span></span>`;
}

const STATUS_WORD: Record<string, string> = {
  ok: "",
  fail: "fails",
  warn: "unsafe",
  uaf: "use after free",
  over: "over-release",
  off: "",
};

function row(s: State, step: Step, i: number): string {
  const d = def(step.id);
  const n = s.order.length;
  const off = !step.on;
  const word = STATUS_WORD[step.status] ?? "";
  const aria = `${i + 1}. ${ACTOR_NAMES[d.actor]}: ${d.call}, ${d.what}.${word ? ` ${word}.` : ""} ${step.note}. After it: ${step.handles} handles, ${step.refs} references, ${step.named ? "named" : "no name"}.`;
  const perm =
    step.id === "create"
      ? `<label class="rco-perm"><input type="checkbox" name="permanent"${s.permanent ? " checked" : ""} disabled> <code>OBJ_PERMANENT</code></label>`
      : "";
  return [
    `<li class="rco-row rco-actor-${d.actor.toLowerCase()}" data-id="${step.id}" data-status="${step.status}" aria-label="${esc(aria)}">`,
    `<span class="rco-move">`,
    `<button type="button" class="rco-grip" name="grip" value="${step.id}" aria-label="Drag, or use arrow keys, to move ${esc(d.call)}" disabled>⠿</button>`,
    `<button type="button" name="up" value="${step.id}" aria-label="Move ${esc(d.call)} earlier"${i === 0 ? ' data-edge="1"' : ""} disabled>▲</button>`,
    `<button type="button" name="down" value="${step.id}" aria-label="Move ${esc(d.call)} later"${i === n - 1 ? ' data-edge="1"' : ""} disabled>▼</button>`,
    `</span>`,
    `<label class="rco-on" title="Include this event"><input type="checkbox" name="on" value="${step.id}"${off ? "" : " checked"} aria-label="Include ${esc(d.call)}" disabled></label>`,
    `<span class="rco-ev">`,
    `<span class="rco-who">${ACTOR_NAMES[d.actor]}</span>`,
    `<code class="rco-call">${esc(d.call)}</code>`,
    `<span class="rco-what">${esc(d.what)}${perm}</span>`,
    `<span class="rco-note">${word ? `<b>${word}</b>${step.note ? ": " : ""}` : ""}${esc(step.note)}</span>`,
    `</span>`,
    `<span class="rco-g rco-gh">${pips(step.handles, MAX_HANDLES, step.holders, true, off)}</span>`,
    `<span class="rco-g rco-gr">${pips(step.refs, MAX_REFS, step.holders, false, off)}</span>`,
    `<span class="rco-g rco-name" data-named="${step.named}">${off ? "" : step.freed ? "freed" : step.named ? "named" : step.exists ? "no name" : "–"}</span>`,
    `</li>`,
  ].join("");
}

export function rows(s: State, run: Run = replay(s.order, s.off, s.permanent)): string {
  return run.steps.map((step, i) => row(s, step, i)).join("");
}

export function outcome(run: Run): string {
  return `<span class="rco-verdict" data-kind="${run.outcome.kind}">${esc(run.outcome.text)}</span>`;
}

const CAPTION =
  "A simulation of the object manager's rules. Each row is one call; the pips after it are the handle count and the reference count, colored by holder (Program A blue, Program B orange, driver purple, object manager gray). Drag rows by the grip or move them with the arrows, untick a row to leave the call out, and tick OBJ_PERMANENT to keep the name after the last handle closes.";

export function render(): string {
  const s = initialState();
  const run = replay(s.order, s.off, s.permanent);
  return [
    `<figure class="refcount-order">`,
    `<div class="rco-head" aria-hidden="true"><span></span><span></span><span>Event</span><span>Handles</span><span>Refs</span><span>Name</span></div>`,
    `<ol class="rco-list" data-part="rows">${rows(s, run)}</ol>`,
    `<div class="rco-foot"><p class="rco-out" data-part="outcome" aria-live="polite">${outcome(run)}</p><button type="button" name="reset" disabled>Restore order</button></div>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
