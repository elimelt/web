// Markup for the non-blocking commit figure. Each protocol gets a row: a
// strip of failure points (one per message the coordinator sends in a
// failure-free run, plus the start), coloured by what the run with the
// failure at that point ends in, and the participants' final states for the
// selected point. A trace of the selected run sits under the rows. The build
// renders everything for the preset; the client redraws the same parts.

import { esc } from "../../shared/format";
import { preferredCell, PROTOS, strip, type Cell, type FailureKind, type Proto, type Result, type Verdict } from "./model";

export interface Props {
  failure?: unknown;
}

export const failureKind = (v: unknown): FailureKind => (v === "partition" ? "partition" : "crash");

export const PROTO_NAME: Record<Proto, string> = { "2pc": "2PC", "3pc": "3PC", paxos: "Paxos Commit" };
const PROTO_NOTE: Record<Proto, string> = {
  "2pc": "cooperative termination",
  "3pc": "BHG termination protocol",
  paxos: "F = 1, three acceptors",
};

const GLYPH: Record<Verdict, string> = { commit: "✓", abort: "×", blocked: "‖", violation: "≠" };
const VERDICT_WORD: Record<Verdict, string> = { commit: "commits", abort: "aborts", blocked: "blocks", violation: "disagrees" };

const list = (xs: string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function pointLabel(c: Cell): string {
  return c.label ? `after ${c.label.replace(" ", " to ")}` : "before any message";
}

/** One sentence on how the run ended. */
export function summary(r: Result): string {
  const by = (d: string) => r.parts.filter((p) => p.decision === d).map((p) => p.id);
  const committed = by("commit");
  const aborted = by("abort");
  const down = r.parts.filter((p) => !p.up && !p.decision).map((p) => p.id);
  switch (r.verdict) {
    case "commit":
      return committed.length === r.parts.length ? "Every participant commits." : `${list(committed)} commit.`;
    case "abort":
      return aborted.length === r.parts.length ? "Every participant aborts." : `${list(aborted)} abort.`;
    case "violation":
      return `Agreement is violated: ${list(committed)} ${committed.length === 1 ? "commits" : "commit"}, ${list(aborted)} ${aborted.length === 1 ? "aborts" : "abort"}.`;
    case "blocked": {
      const rest = [
        committed.length ? `${list(committed)} ${committed.length === 1 ? "commits" : "commit"}` : "",
        aborted.length ? `${list(aborted)} ${aborted.length === 1 ? "aborts" : "abort"}` : "",
        down.length ? `${list(down)} ${down.length === 1 ? "is" : "are"} down` : "",
      ].filter(Boolean);
      const verb = r.blocked.length === 1 ? "is" : "are";
      return `${list(r.blocked)} ${verb} blocked, prepared and holding locks until the failure is repaired${rest.length ? `; ${rest.join(", ")}` : ""}.`;
    }
  }
}

function stripHtml(cells: Cell[], proto: Proto, selected: number): string {
  // Group consecutive messages of one kind under a label.
  const groups: { kind: string; from: number; to: number }[] = [{ kind: "start", from: 0, to: 0 }];
  cells.forEach((c, i) => {
    if (!c.label) return;
    const kind = c.label.split(" ")[0];
    const g = groups[groups.length - 1];
    if (g.kind === kind && g.to === i - 1) g.to = i;
    else groups.push({ kind, from: i, to: i });
  });
  const heads = groups
    .map((g) => `<span class="nbc-group" style="grid-column:${g.from + 1} / ${g.to + 2}">${g.kind === "start" ? "" : esc(g.kind)}</span>`)
    .join("");
  const buttons = cells
    .map((c, i) => {
      const v = c.result.verdict;
      const dest = c.label ? c.label.split(" ")[1] : "–";
      const label = `${PROTO_NAME[proto]}, failure ${pointLabel(c)}: ${VERDICT_WORD[v]}`;
      return (
        `<button type="button" class="nbc-cell v-${v}" data-proto="${proto}" data-k="${i}" aria-pressed="${i === selected}" aria-label="${esc(label)}" title="${esc(label)}" disabled>` +
        `<span class="nbc-dest">${esc(dest)}</span><span class="nbc-glyph" aria-hidden="true">${GLYPH[v]}</span></button>`
      );
    })
    .join("");
  return `<div class="nbc-strip">${heads}${buttons}</div>`;
}

const STATE_WORD: Record<string, string> = { commit: "committed", abort: "aborted" };

function partsHtml(r: Result): string {
  return r.parts
    .map((p) => {
      const word = p.decision ? STATE_WORD[p.decision] : p.up ? "blocked" : "down";
      const cls = p.decision ?? (p.up ? "blocked" : "down");
      return `<span class="nbc-part s-${cls}"><b>${p.id}</b> ${word}</span>`;
    })
    .join("");
}

export function rowHtml(proto: Proto, cells: Cell[], selected: number): string {
  const r = cells[selected].result;
  return (
    `<div class="nbc-row" data-row="${proto}">` +
    `<div class="nbc-name"><b>${PROTO_NAME[proto]}</b> <span>${esc(PROTO_NOTE[proto])}</span></div>` +
    stripHtml(cells, proto, selected) +
    `<div class="nbc-out"><div class="nbc-parts">${partsHtml(r)}</div><p class="nbc-sum v-${r.verdict}">${esc(summary(r))}</p></div>` +
    `</div>`
  );
}

const failureWord = (kind: FailureKind): string => (kind === "crash" ? "C crashes" : "the network splits {C, P1} from the rest");

export function traceHtml(proto: Proto, kind: FailureKind, cell: Cell): string {
  const r = cell.result;
  const lines = r.history.map((line) => {
    const i = line.indexOf(": ");
    return `<li><span class="nbc-t">${esc(line.slice(0, i))}</span><span>${esc(line.slice(i + 2))}</span></li>`;
  });
  return (
    `<p class="nbc-trace-head"><b>${PROTO_NAME[proto]}</b>, ${esc(failureWord(kind))} ${esc(pointLabel(cell))}. ` +
    `${r.messages} messages, ${r.forced} forced log writes.</p>` +
    `<ol class="nbc-trace-list">${lines.join("")}</ol>`
  );
}

const LEGEND = (["commit", "abort", "blocked", "violation"] as Verdict[])
  .map((v) => `<span><i class="nbc-swatch v-${v}" aria-hidden="true">${GLYPH[v]}</i>${VERDICT_WORD[v]}</span>`)
  .join("");

const CAPTION: Record<FailureKind, string> = {
  crash:
    "Simulation of one transaction with three participants. In each row, a cell is a run in which the coordinator C crashes right after sending that message (the first cell: before sending anything) and stays down. In Paxos Commit, C shares a machine with acceptor A1, so the crash removes A1 too; a backup leader runs beside acceptor A2.",
  partition:
    "Simulation of one transaction with three participants. In each row, a cell is a run in which the network splits {C, P1} from {P2, P3} right after C sends that message, and stays split; messages crossing the split, including those already in flight, are lost. In Paxos Commit, acceptor A1 is on C's side and acceptors A2 and A3 (with the backup leader) are on the other.",
};

export function render(props: Props): string {
  const kind = failureKind(props.failure);
  const strips = PROTOS.map((p) => strip(p, kind));
  const sel = PROTOS.map((p) => preferredCell(p, kind));
  const focus = kind === "crash" ? 0 : 1;
  return [
    `<figure class="nbc" data-failure="${kind}">`,
    `<div class="nbc-rows" data-part="rows">${PROTOS.map((p, i) => rowHtml(p, strips[i], sel[i])).join("")}</div>`,
    `<div class="nbc-legend">${LEGEND}</div>`,
    `<div class="nbc-trace" data-part="trace" aria-live="polite">${traceHtml(PROTOS[focus], kind, strips[focus][sel[focus]])}</div>`,
    `<figcaption>${esc(CAPTION[kind])} Select a cell to see that run's final states and its trace; times are in message delays. The protocols run in the browser, and the model is tested against every crash and partition point for two to four participants.</figcaption>`,
    `</figure>`,
  ].join("");
}
