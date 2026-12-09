// Markup for the lease race stepper. The build renders the chosen scenario at
// step 0 with every control disabled; the client redraws the same parts from
// these functions after each click.

import { esc } from "../../shared/format";
import {
  maxSteps,
  MODE_LABELS,
  MODES,
  modeKey,
  outcome,
  SCENARIO_KEYS,
  SCENARIOS,
  scenarioKey,
  trace,
  type Mode,
  type Trace,
} from "./model";

export interface Props {
  scenario?: unknown;
  mode?: unknown;
}

export const ROWS = maxSteps();

function cell(label: string, value: string, extra = "", cls = ""): string {
  return `<div class="lsrc-cell${cls}"><span class="lsrc-label">${label}</span><b>${value}</b><span class="lsrc-extra">${extra || "&nbsp;"}</span></div>`;
}

export function state(t: Trace, pos: number): string {
  const w = t.states[pos].world;
  const stale = w.cache !== null && w.cache < w.db;
  const cacheVal = w.cache === null ? "empty" : `v${w.cache}`;
  const tokens =
    t.mode === "plain" ? "" : w.tokens.length === 0 ? "no token out" : `${w.tokens.length === 1 ? "token" : "tokens"} ${w.tokens.join(", ")}`;
  return (
    cell("cache x", cacheVal, stale ? "stale" : tokens, stale ? " lsrc-stale" : "") +
    cell("database x", `v${w.db}`) +
    cell("DB reads", String(w.dbReads), w.rejected ? `${w.rejected} ${w.rejected === 1 ? "fill" : "fills"} rejected` : "")
  );
}

export function log(t: Trace, pos: number): string {
  const rows = t.steps.map((s, i) => {
    const st = i < pos ? "done" : i === pos ? "next" : "todo";
    const res = i < pos && s.result ? `<span class="lsrc-res" data-tone="${s.tone}"> → ${esc(s.result)}</span>` : "";
    return `<li class="lsrc-row" data-state="${st}"><span class="lsrc-no">${i + 1}</span><span class="lsrc-who lsrc-${s.role}">${esc(s.actor)}</span><span class="lsrc-act"><span>${esc(s.action)}</span>${res}</span></li>`;
  });
  return rows.join("");
}

export function note(t: Trace, pos: number): { text: string; tone: string } {
  if (pos === 0) return { text: SCENARIOS[t.scenario].intro, tone: "plain" };
  if (pos === t.steps.length) {
    const o = outcome(t);
    return { text: o.text, tone: o.tone };
  }
  return { text: t.steps[pos - 1].note, tone: t.steps[pos - 1].tone };
}

export const count = (t: Trace, pos: number) => `Step ${pos} of ${t.steps.length}`;

export function ariaLabel(t: Trace): string {
  const o = outcome(t);
  return `Simulated look-aside cache, ${SCENARIOS[t.scenario].label.toLowerCase()} scenario, ${MODE_LABELS[t.mode].toLowerCase()} protocol. ${o.text}`;
}

const CAPTION =
  "A simulation of a look-aside cache with one key x. Blue clients read through the cache; the orange client W writes the database and then deletes x. Step through a fixed interleaving under each protocol. Tokens: a miss returns a lease token, a delete invalidates it, and a fill is stored only with a valid token. Tokens + wait: as Tokens, with at most one token out per key; other readers that miss wait and retry. In the log, red marks a step that serves or stores a stale value, green one that keeps the cache current (a fresh hit or a rejected stale fill), and purple a reader told to wait. The cache tile's second line reads stale when the cached version is older than the database's, and otherwise lists the lease tokens outstanding.";

export function render(props: Props = {}): string {
  const key = scenarioKey(props.scenario);
  const mode: Mode = modeKey(props.mode);
  const t = trace(key, mode);
  const n = note(t, 0);
  const seg = (name: string, value: string, label: string, on: boolean) =>
    `<button type="button" name="${name}" value="${value}" aria-pressed="${on}" disabled>${esc(label)}</button>`;
  return `<figure class="lsrc" data-scenario="${key}" data-mode="${mode}" aria-label="${esc(ariaLabel(t))}">
<form class="lsrc-controls" autocomplete="off">
<div class="lsrc-group" role="group" aria-label="Scenario"><span class="lsrc-glabel">Scenario</span>${SCENARIO_KEYS.map((k) => seg("scenario", k, SCENARIOS[k].label, k === key)).join("")}</div>
<div class="lsrc-group" role="group" aria-label="Cache protocol"><span class="lsrc-glabel">Cache</span>${MODES.map((m) => seg("mode", m, MODE_LABELS[m], m === mode)).join("")}</div>
</form>
<div class="lsrc-state" data-part="state" aria-live="polite">${state(t, 0)}</div>
<ol class="lsrc-log" data-part="log" style="--lsrc-rows: ${ROWS}" aria-label="Operations">${log(t, 0)}</ol>
<p class="lsrc-note" data-part="note" data-tone="${n.tone}">${esc(n.text)}</p>
<div class="lsrc-foot"><button type="button" name="back" disabled>Back</button><button type="button" name="step" disabled>Step</button><button type="button" name="reset" disabled>Reset</button><span class="lsrc-count" data-part="count">${count(t, 0)}</span></div>
<figcaption>${esc(CAPTION)}</figcaption>
</figure>`;
}
