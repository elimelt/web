// Markup for the Coda client modify log figure, a static figure. The build
// replays the whole scenario through the port of Venus's log routines and
// draws one table row per step: the operation, the record it appended, and
// that record's fate (cancelled by a later step, or validated at
// reintegration). Earlier records an operation cancels are listed beside it.

import { esc } from "../../shared/format";
import { ledger, presets, startPreset, type Ledger, type LedgerRec, type LedgerRow } from "./model";

export interface Props {
  preset?: unknown;
}

const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const list = (xs: number[]): string => (xs.length === 1 ? `${xs[0]}` : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

function fate(r: LedgerRec): string {
  if (r.cancelledBy !== undefined) {
    const side = r.overriddenBy !== undefined ? `; step ${r.overriddenBy}'s ${r.op} now overrides it` : "";
    return `<span class="codcm-fate codcm-cancelled">cancelled by step ${r.cancelledBy}${side}</span>`;
  }
  if (r.check === "ok") return `<span class="codcm-fate codcm-ok">✓ valid, shipped</span>`;
  if (r.check === "conflict") return `<span class="codcm-fate codcm-conflict">✗ conflict: ${esc(r.why ?? "")}</span>`;
  if (r.check === "unchecked") return `<span class="codcm-fate codcm-unchecked">not reached</span>`;
  return `<span class="codcm-fate">in the log</span>`;
}

function row(r: LedgerRow, recorded: boolean): string {
  const text = r.who === "B" ? cap(r.text) : recorded ? cap(r.text) : `A ${r.text}`;
  const cancels = r.cancels.length ? `<span class="codcm-cancels">cancels the record${r.cancels.length > 1 ? "s" : ""} of step${r.cancels.length > 1 ? "s" : ""} ${list(r.cancels)}</span>` : "";
  let rec: string;
  let out: string;
  if (r.who === "B") {
    rec = `<span class="codcm-none">at the server</span>`;
    out = `<span class="codcm-fate codcm-byb">${esc(r.server ?? "")}</span>`;
  } else if (!r.recs.length) {
    rec = `<span class="codcm-none">${r.absorbed ? "not logged" : "nothing logged"}</span>${cancels}`;
    out = r.absorbed ? `<span class="codcm-fate">created while disconnected, so nothing about it reaches the server</span>` : "";
  } else {
    rec =
      r.recs.map((x) => `<span class="codcm-rec${x.cancelledBy !== undefined ? " codcm-struck" : ""}"><span class="codcm-op">${x.op}</span> ${esc(x.label)}</span>`).join("") + cancels;
    out = r.recs.map(fate).join("");
  }
  return `<tr class="codcm-${r.who === "B" ? "b" : "a"}"><th scope="row">${r.step}</th><td>${esc(text)}</td><td>${rec}</td><td>${out}</td></tr>`;
}

export function table(l: Ledger, recorded: boolean): string {
  return (
    `<table class="codcm-table"><thead><tr><th scope="col">Step</th><th scope="col">Operation</th><th scope="col">Record logged</th><th scope="col">Fate of the record</th></tr></thead>` +
    `<tbody>${l.rows.map((r) => row(r, recorded)).join("")}</tbody></table>`
  );
}

export const tally = (l: Ledger): string =>
  `Client A performed <strong>${l.ops}</strong> operations and appended <strong>${l.appended}</strong> records; <strong>${l.cancelled}</strong> ${l.cancelled === 1 ? "was" : "were"} cancelled, so the log ships <strong>${l.inLog}</strong>. Without the optimizations it would ship <strong>${l.unoptimized}</strong>.`;

const CAPTION: Record<string, string> = {
  vim:
    "A replay of recorded data: the end of one save and all of the next in vim 9.1, captured with strace on a copy of the Lua sources and mapped to the operations Venus logs. " +
    "Each step is logged by a port of Venus's log routines with the optimizations on. Nobody else updates lapi.c, so reintegration succeeds.",
  conflict:
    "A constructed scenario, not a recording. Client A edits files in doc/ while disconnected; client B, still connected, creates plan.txt and saves notes.txt. " +
    "The server checks files by version and directories by name, so B's new file in doc/ does not conflict with A's, but the two saves of notes.txt do.",
};

export function render(props: Props = {}): string {
  const key = startPreset(props.preset);
  const sc = presets[key];
  const l = ledger(sc);
  return [
    `<figure class="codcm" data-preset="${key}">`,
    table(l, sc.recorded),
    `<p class="codcm-result" data-tone="${l.outcome === "committed" ? "good" : l.outcome === "aborted" ? "bad" : "plain"}"><strong>Reintegration.</strong> ${esc(l.text)}</p>`,
    `<p class="codcm-tally">${tally(l)}</p>`,
    `<figcaption>${esc(CAPTION[key])}</figcaption>`,
    `</figure>`,
  ].join("");
}
