// Markup for the Coda client modify log stepper. The build renders the whole
// figure at step 0 with its controls disabled; the client module redraws the
// same parts from these functions after each step.

import { esc } from "../../shared/format";
import { extent, presets, startPreset, type Row, type ServerRow, type View, viewAt } from "./model";

export interface Props {
  preset?: unknown;
}

const PHASES: [View["phase"], string][] = [
  ["hoarding", "Hoarding"],
  ["emulation", "Emulation"],
  ["reintegration", "Reintegration"],
];

const MARK: Record<Row["state"], string> = {
  kept: "",
  new: "logged",
  cancelled: "cancelled",
  ok: "✓ valid",
  conflict: "✗ conflict",
  unchecked: "not reached",
};

export function phases(v: View): string {
  return PHASES.map(([k, label]) => `<li${k === v.phase ? ' class="codcm-on" aria-current="step"' : ""}>${label}</li>`).join("");
}

export function logRows(v: View): string {
  if (!v.rows.length) return `<li class="codcm-empty">${v.phase === "hoarding" ? "No log yet: client A is connected." : "Empty."}</li>`;
  return v.rows
    .map(
      (r) =>
        `<li class="codcm-row codcm-${r.state}"><span class="codcm-seq">${r.seq + 1}</span><span class="codcm-op">${r.op}</span>` +
        `<span class="codcm-name">${esc(r.label)}</span><span class="codcm-mark">${MARK[r.state]}</span></li>`,
    )
    .join("");
}

export function serverRows(rows: ServerRow[]): string {
  return rows
    .map(
      (r) =>
        `<li class="codcm-srow${r.changed ? " codcm-byb" : ""}"><span class="codcm-name">${esc(r.name)}</span>` +
        `<span class="codcm-ver">${r.version}</span><span class="codcm-mark">${r.changed ? "by B" : ""}</span></li>`,
    )
    .join("");
}

export const count = (v: View): string => `Step ${v.step} of ${v.total}`;

export const tally = (v: View): string =>
  `Operations by A: <strong>${v.ops}</strong> · records appended: <strong>${v.appended}</strong> · ` +
  `in the log: <strong>${v.inLog}</strong> · cancelled: <strong>${v.cancelled}</strong>`;

const CAPTION: Record<string, string> = {
  vim:
    "A replay of recorded data: the end of one save and all of the next in vim 9.1, captured with strace on a copy of the Lua sources and mapped to the operations Venus logs. " +
    "Each Next applies one operation to a log computed by a port of Venus's log routines; untick Log optimizations to see the log Venus would ship without cancellation. Nobody else updates lapi.c, so reintegration succeeds.",
  conflict:
    "A constructed scenario, not a recording. Client A edits files in doc/ while disconnected; client B, still connected, creates plan.txt and saves notes.txt. " +
    "The server checks files by version and directories by name, so B's new file in doc/ does not conflict with A's, but the two saves of notes.txt do.",
};

export function render(props: Props): string {
  const key = startPreset(props.preset);
  const sc = presets[key];
  const v = viewAt(sc, 0, true);
  const ext = extent(sc);
  return [
    `<figure class="codcm" data-preset="${key}" style="--codcm-rows:${ext.rows};--codcm-srows:${ext.server}">`,
    `<form class="codcm-controls" autocomplete="off">`,
    `<div class="codcm-bar"><button type="button" name="next" class="codcm-primary" disabled>Next</button>` +
      `<button type="button" name="back" disabled>Back</button><button type="button" name="end" disabled>To end</button>` +
      `<button type="button" name="reset" disabled>Reset</button><span class="codcm-count" data-part="count">${count(v)}</span></div>`,
    `<label class="codcm-opt"><input type="checkbox" name="opts" checked disabled><span>Log optimizations (cancel records that later operations make redundant)</span></label>`,
    `</form>`,
    `<ol class="codcm-phases" data-part="phases">${phases(v)}</ol>`,
    `<p class="codcm-status" data-part="status" data-tone="${v.tone}" aria-live="polite">${esc(v.text)}</p>`,
    `<div class="codcm-panels">`,
    `<div class="codcm-panel codcm-logpanel"><p class="codcm-head">Client A's modify log</p><ol class="codcm-list" data-part="log">${logRows(v)}</ol></div>`,
    `<div class="codcm-panel codcm-serverpanel"><p class="codcm-head">Server</p><ul class="codcm-list" data-part="server">${serverRows(v.server)}</ul></div>`,
    `</div>`,
    `<p class="codcm-tally" data-part="tally">${tally(v)}</p>`,
    `<figcaption>${esc(CAPTION[key])}</figcaption>`,
    `</figure>`,
  ].join("");
}
