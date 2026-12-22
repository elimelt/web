// Markup for the lease race. The reader schedules the clients: each client's
// row carries a button that runs its next operation, and the three protocol
// columns show what that operation is under each protocol, the state of key x
// and every move so far. The build renders the stale-set example's schedule
// with the buttons disabled; the client redraws the same parts from these
// functions after each move.

import { esc } from "../../shared/format";
import {
  CLIENTS,
  EXAMPLE_KEYS,
  EXAMPLES,
  exampleKey,
  MAX_MOVES,
  MODE_LABELS,
  MODES,
  nextAction,
  play,
  type Mode,
  type Run,
  type Step,
} from "./model";

export interface Props {
  example?: unknown;
}

const cols = `<colgroup><col class="lsrc-c0">${MODES.map(() => `<col>`).join("")}</colgroup>`;

/** The state rows: key x in the cache and the database, outstanding tokens, and the counters. */
export function state(run: Run): string {
  const row = (label: string, cell: (m: Mode) => string) =>
    `<tr><th scope="row">${label}</th>${MODES.map((m) => `<td>${cell(m)}</td>`).join("")}</tr>`;
  const w = (m: Mode) => run.lanes[m].world;
  return [
    row("cache x", (m) => {
      const x = w(m);
      if (x.cache === null) return `<span class="lsrc-dim">empty</span>`;
      const stale = x.cache < x.deleted;
      return stale ? `<b class="lsrc-bad">v${x.cache} stale</b>` : `<b>v${x.cache}</b>`;
    }),
    row("database x", (m) => `<b>v${w(m).db}</b>`),
    row("tokens out", (m) => (m === "plain" ? `<span class="lsrc-dim">none issued</span>` : w(m).tokens.length ? w(m).tokens.map((t) => `t${t}`).join(", ") : `<span class="lsrc-dim">none</span>`)),
    row("DB reads", (m) => String(w(m).dbReads)),
    row("stale sets / reads", (m) => `<span class="${w(m).staleSets + w(m).staleReads ? "lsrc-bad" : ""}">${w(m).staleSets} / ${w(m).staleReads}</span>`),
  ].join("");
}

/** One row per client: the button that runs it, and its next operation under each protocol. */
export function clients(run: Run, disabled = true): string {
  const full = run.moves.length >= MAX_MOVES;
  const sub = `<tr class="lsrc-sub"><th scope="rowgroup" colspan="${MODES.length + 1}">Next operation of each client</th></tr>`;
  return sub + CLIENTS.map((c) => {
    const ops = MODES.map((m) => {
      const l = run.lanes[m];
      return nextAction(l.clients.find((x) => x.id === c.id)!, l.world, m);
    });
    const label = `Run ${c.id}'s next operation: ${MODES.map((m, i) => `${MODE_LABELS[m]} ${ops[i]}`).join("; ")}`;
    return (
      `<tr class="lsrc-client"><th scope="row"><button type="button" name="client" value="${c.id}" class="lsrc-${c.role}" aria-label="${esc(label)}"${disabled || full ? " disabled" : ""}>${c.id}<span class="lsrc-play" aria-hidden="true">▸</span></button></th>` +
      ops.map((o) => `<td><code>${esc(o)}</code></td>`).join("") +
      `</tr>`
    );
  }).join("");
}

const cell = (s: Step): string =>
  `<td data-tone="${s.tone}" title="${esc(s.note)}"><code>${esc(s.action)}</code>${s.result ? `<span class="lsrc-res"> → ${esc(s.result)}</span>` : ""}</td>`;

/** Every move so far, newest first. */
export function log(run: Run): string {
  if (!run.moves.length) return `<tr><td class="lsrc-empty" colspan="${MODES.length + 1}">No moves yet. Pick a client above.</td></tr>`;
  return run.moves
    .map((mv, i) => {
      const role = CLIENTS.find((c) => c.id === mv.actor)!.role;
      return `<tr><th scope="row"><span class="lsrc-no">${i + 1}</span><span class="lsrc-who lsrc-${role}">${mv.actor}</span></th>${MODES.map((m) => cell(mv.steps[m])).join("")}</tr>`;
    })
    .reverse()
    .join("");
}

/** The explanation of the newest move: one sentence per protocol, merged where they agree. */
export function note(run: Run): { text: string; tone: string } {
  const last = run.moves[run.moves.length - 1];
  if (!last) {
    return { text: "x is cached as v1. Run the clients in any order; every protocol column receives the same schedule.", tone: "plain" };
  }
  const groups: { modes: Mode[]; step: Step }[] = [];
  for (const m of MODES) {
    const g = groups.find((x) => x.step.note === last.steps[m].note);
    if (g) g.modes.push(m);
    else groups.push({ modes: [m], step: last.steps[m] });
  }
  const rank: Record<string, number> = { bad: 4, good: 3, wait: 2, window: 1, plain: 0 };
  const tone = groups.map((g) => g.step.tone).sort((a, b) => rank[b] - rank[a])[0];
  if (groups.length === 1) return { text: groups[0].step.note, tone };
  return { text: groups.map((g) => `${g.modes.map((m) => MODE_LABELS[m]).join(" and ")}: ${g.step.note}`).join(" "), tone };
}

export const count = (run: Run): string =>
  run.moves.length >= MAX_MOVES ? `${MAX_MOVES} moves, the limit` : `${run.moves.length} ${run.moves.length === 1 ? "move" : "moves"}`;

export function ariaLabel(run: Run): string {
  const parts = MODES.map((m) => {
    const w = run.lanes[m].world;
    return `${MODE_LABELS[m]}: ${w.staleSets} stale sets, ${w.staleReads} stale reads, ${w.dbReads} database reads`;
  });
  return `Simulated look-aside cache scheduled by the reader, after ${run.moves.length} moves. ${parts.join("; ")}.`;
}

const CAPTION =
  "A simulation of a look-aside cache with one key x, run three times on the same schedule. Blue readers get x and, on a miss, read the database and fill the cache; the orange writer W commits a new version and then deletes x. Tokens: a miss returns a lease token, a delete invalidates it, and a fill is stored only with a valid token. Tokens + wait: as Tokens, with at most one token out per key; other readers that miss wait and retry. Red marks a stale set or a stale read (a version older than one whose delete has completed), green a fresh hit or a rejected stale fill, purple a reader told to wait, and gray italics a hit between W's commit and its delete.";

export function render(props: Props = {}): string {
  const key = exampleKey(props.example);
  const schedule = EXAMPLES[key].schedule;
  const run = play(schedule);
  const n = note(run);
  const heads = `<tr><th scope="col">Client</th>${MODES.map((m) => `<th scope="col">${esc(MODE_LABELS[m])}</th>`).join("")}</tr>`;
  const examples = EXAMPLE_KEYS.map((k) => `<button type="button" name="example" value="${k}" disabled>${esc(EXAMPLES[k].label)}</button>`).join("");
  return `<figure class="lsrc" data-schedule="${schedule.join(" ")}" aria-label="${esc(ariaLabel(run))}">
<table class="lsrc-grid">${cols}
<thead>${heads}</thead>
<tbody class="lsrc-state" data-part="state">${state(run)}</tbody>
<tbody class="lsrc-clients" data-part="clients">${clients(run)}</tbody>
</table>
<p class="lsrc-note" data-part="note" data-tone="${n.tone}" aria-live="polite">${esc(n.text)}</p>
<div class="lsrc-logwrap" data-part="logwrap" tabindex="0" aria-label="Moves so far, newest first">
<table class="lsrc-log">${cols}<tbody data-part="log">${log(run)}</tbody></table>
</div>
<div class="lsrc-foot"><span class="lsrc-count" data-part="count">${count(run)}</span><button type="button" name="undo" disabled>Undo</button><button type="button" name="clear" disabled>Clear</button><span class="lsrc-ex">Load<span class="lsrc-exb">${examples}</span></span></div>
<figcaption>${esc(CAPTION)}</figcaption>
</figure>`;
}
