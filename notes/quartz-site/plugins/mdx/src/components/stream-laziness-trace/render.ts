// Markup for the stream laziness trace. The build renders the starting
// pipeline and its trace with the controls disabled; the client redraws the
// pipeline from these functions after every edit.

import { esc } from "../../shared/format";
import { lambdaCalls, MAX_OPS, OP_CODE, OPS, SOURCE, START_OPS, START_TERMINAL, TERMINAL_CODE, TERMINALS, trace, type Op, type Terminal, type Trace } from "./model";

export interface State {
  ops: Op[];
  terminal: Terminal;
}

export const initialState = (): State => ({ ops: [...START_OPS], terminal: START_TERMINAL });

const P = "stream-laziness-trace";
const FATE_WORD = { pass: "passed on", drop: "dropped", buffer: "buffered", taken: "consumed" } as const;
const TERMINAL_LABEL: Record<Terminal, string> = { none: "no terminal operation", findFirst: ".findFirst()", count: ".count()", toList: ".toList()" };

function cells(t: Trace, stage: number, label: string): string {
  return SOURCE.map((src, origin) => {
    const k = t.events.findIndex((e) => e.stage === stage && e.origin === origin);
    if (k < 0) return `<span class="${P}-cell ${P}-never" aria-label="${esc(`${label}: never saw "${src}"`)}"></span>`;
    const e = t.events[k];
    return `<span class="${P}-cell ${P}-${e.fate}" aria-label="${esc(`${label}: step ${k + 1}, "${e.value}" ${FATE_WORD[e.fate]}`)}"><span class="${P}-step">${k + 1}</span><span class="${P}-val">${esc(e.value)}</span></span>`;
  }).join("");
}

function times(n: number): string {
  return n === 0 ? "never" : n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
}

export function summary(s: State, t: Trace): string {
  if (s.terminal === "none") return "No terminal operation: the pipeline is only described, and no lambda runs.";
  if (t.sizedCount)
    return `<code>count()</code> returns ${t.result} from the stream's known size without traversing it, so no lambda runs (Java 9 and later). Add a <code>filter</code> or <code>distinct</code>, which make the size unknown, and the pipeline runs.`;
  const parts: string[] = [];
  const calls = lambdaCalls(s.ops, t);
  if (calls.length) parts.push(`Lambda calls: ${calls.map((c) => `<code>${c.op}</code> ${times(c.calls)}`).join(", ")}.`);
  else parts.push("No stage here runs a lambda of the pipeline's own.");
  for (const b of t.barriers) {
    const held = t.events.filter((e) => e.stage === b).length;
    parts.push(`<code>sorted()</code> on line ${b + 1} buffered ${held} element${held === 1 ? "" : "s"} before passing any on.`);
  }
  const pulled = new Set(t.events.filter((e) => e.stage === 0).map((e) => e.origin)).size;
  if (pulled < SOURCE.length) parts.push(`The source was read for ${pulled} of its ${SOURCE.length} elements.`);
  return parts.join(" ");
}

export function grid(s: State, disabled = true): string {
  const d = disabled ? " disabled" : "";
  const t = trace(s.ops, s.terminal);
  const rows: string[] = [];
  rows.push(
    `<div class="${P}-row ${P}-head"><code class="${P}-code">Stream.of(${SOURCE.map((x) => `"${x}"`).join(", ")})</code><span class="${P}-cells" aria-hidden="true">${SOURCE.map((x) => `<span class="${P}-src">${x}</span>`).join("")}</span><span class="${P}-calls"></span></div>`,
  );
  const lambdaRows = new Map(lambdaCalls(s.ops, t).map((c) => [c.stage, c.calls]));
  s.ops.forEach((op, i) => {
    const barrier = t.barriers.includes(i);
    const label = `Line ${i + 1}, ${OP_CODE[op]}`;
    rows.push(
      `<div class="${P}-row${barrier ? ` ${P}-barrier` : ""}" data-stage="${i}">`,
      `<span class="${P}-op"><code class="${P}-code">${esc(OP_CODE[op])}</code><span class="${P}-tools">`,
      `<button type="button" name="up" value="${i}" aria-label="Move ${esc(OP_CODE[op])} up"${i === 0 ? " disabled" : d}>↑</button>`,
      `<button type="button" name="down" value="${i}" aria-label="Move ${esc(OP_CODE[op])} down"${i === s.ops.length - 1 ? " disabled" : d}>↓</button>`,
      `<button type="button" name="remove" value="${i}" aria-label="Remove ${esc(OP_CODE[op])}"${d}>×</button>`,
      `</span>${barrier ? `<span class="${P}-tag">barrier</span>` : ""}</span>`,
      `<span class="${P}-cells">${cells(t, i, label)}</span>`,
      `<span class="${P}-calls">${lambdaRows.has(i) ? `${lambdaRows.get(i)}×` : ""}</span>`,
      `</div>`,
    );
  });
  const options = TERMINALS.map((x) => `<option value="${x}"${x === s.terminal ? " selected" : ""}>${esc(TERMINAL_LABEL[x])}</option>`).join("");
  rows.push(
    `<div class="${P}-row ${P}-term" data-stage="${s.ops.length}">`,
    `<span class="${P}-op"><select name="terminal" aria-label="Terminal operation"${d}>${options}</select>${s.terminal === "none" ? "" : `<span class="${P}-result">→ <code>${esc(t.result)}</code></span>`}</span>`,
    `<span class="${P}-cells">${cells(t, s.ops.length, `Terminal ${TERMINAL_CODE[s.terminal] || "none"}`)}</span>`,
    `<span class="${P}-calls"></span>`,
    `</div>`,
  );
  const full = s.ops.length >= MAX_OPS;
  const adds = OPS.map((op) => `<button type="button" name="add" value="${op}"${full ? " disabled" : d}>+ <code>${esc(OP_CODE[op].replace(/^\./, ""))}</code></button>`).join("");
  return [
    `<div class="${P}-grid" role="group" aria-label="Pipeline and trace">${rows.join("")}</div>`,
    `<div class="${P}-adds"><span class="${P}-addlbl">Add</span>${adds}</div>`,
    `<p class="${P}-summary" aria-live="polite">${summary(s, t)}</p>`,
  ].join("");
}

const CAPTION =
  "Each line of the pipeline is a row; each column follows one source element through it. A cell's number is the order in which the stage saw that element (as a <code>peek</code> before the stage would print it), its text the value at that point; a struck-out value was dropped there, and a dashed cell was buffered by a barrier. Edit the pipeline with the arrows, ×, the Add buttons and the terminal menu. The trace is a model of sequential evaluation in OpenJDK 21, checked line by line against 1,104 recorded runs (276 pipelines, each with the four terminal choices).";

export function render(): string {
  const s = initialState();
  return [`<figure class="${P}">`, `<div data-part="body">${grid(s)}</div>`, `<figcaption>${CAPTION}</figcaption>`, `</figure>`].join("");
}
