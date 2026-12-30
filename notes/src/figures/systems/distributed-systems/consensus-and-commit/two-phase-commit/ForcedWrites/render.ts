// Two runs drawn as time lines, one box per log record, and under them the
// shortest run that breaks the chosen setting.

import { cost, keyOf, settingOf, type Loss, type Rec, type Setting } from "./model.ts";
import verdicts from "./verdicts.json" with { type: "json" };

/** Presumed abort without forced commits at the databases, which is unsafe. */
export const OPENING = "abort:011000";

interface Box { rec?: Rec; row: number; col: number; text: string; name?: string }
const RUNS: { id: "commit" | "abort"; title: string; boxes: Box[] }[] = [
  {
    id: "commit",
    title: "Both vote yes",
    boxes: [
      { rec: "list", row: 1, col: 1, text: "list", name: "Coordinator, the list of databases it is about to ask" },
      { rec: "yes", row: 2, col: 2, text: "yes", name: "Reno, its yes" },
      { rec: "yes", row: 3, col: 2, text: "yes", name: "Elko, its yes" },
      { rec: "commitC", row: 1, col: 3, text: "commit", name: "Coordinator, commit" },
      { row: 1, col: 4, text: "tell customer" },
      { rec: "commitP", row: 2, col: 4, text: "commit", name: "Reno, commit" },
      { rec: "commitP", row: 3, col: 4, text: "commit", name: "Elko, commit" },
    ],
  },
  {
    id: "abort",
    title: "Elko votes no",
    boxes: [
      { rec: "list", row: 1, col: 1, text: "list", name: "Coordinator, the list of databases it is about to ask" },
      { rec: "yes", row: 2, col: 2, text: "yes", name: "Reno, its yes" },
      { rec: "abortC", row: 1, col: 3, text: "abort", name: "Coordinator, abort" },
      { row: 1, col: 4, text: "tell customer" },
      { rec: "abortP", row: 2, col: 4, text: "abort", name: "Reno, abort" },
      { row: 3, col: 2, text: "no" },
    ],
  },
];

export function verdict(s: Setting): { safe: boolean; lines: string[]; lost?: Loss } {
  const i = (verdicts.settings as Record<string, number>)[keyOf(s)];
  return i < 0 ? { safe: true, lines: [] } : { safe: false, ...(verdicts.stories[i] as { lines: string[]; lost: Loss }) };
}

/** The box that the crash emptied: which run, which record, whose. */
export function lostBox(s: Setting): string {
  const { lines, lost } = verdict(s);
  return lost ? boxId(lines[0] === "Both vote yes." ? "commit" : "abort", lost.rec, lost.who === "C" ? 1 : lost.who + 2) : "";
}
const boxId = (run: string, rec: Rec, row: number): string => `${run} ${rec} ${row}`;

/** Kinds of record that are forced and needn't be. */
export const spare = (s: Setting): Rec[] =>
  verdict(s).safe ? [...s.forced].filter((r) => verdict({ ...s, forced: new Set([...s.forced].filter((o) => o !== r)) }).safe) : [];

const times = (n: number): string => (n === 1 ? "1 forced write" : `${n} forced writes`);

export const costHtml = (s: Setting, id: "commit" | "abort"): string => times(cost(s)[id]);

export function verdictHtml(s: Setting): string {
  const v = verdict(s);
  if (v.safe) {
    const n = spare(s).length;
    const rest = n === 0 ? "Every forced write is needed." : n === 1 ? "One kind of record is forced unnecessarily." : `${["Two", "Three"][n - 2]} kinds of record are forced unnecessarily.`;
    return `<p class="fw-safe">No run breaks this setting.</p><p class="fw-rest">${rest}</p>`;
  }
  return `<p class="fw-broken">This run ends with both a commit and an abort:</p><ol>${v.lines.map((l) => `<li>${l}</li>`).join("")}</ol>`;
}

export function render(): string {
  const s = settingOf(OPENING);
  const gone = lostBox(s);
  const box = (id: string, b?: Box): string => {
    if (!b) return "";
    if (!b.rec) return `<span class="fw-plain">${b.text}</span>`;
    return `<button type="button" data-rec="${b.rec}" data-box="${boxId(id, b.rec, b.row)}" aria-pressed="${s.forced.has(b.rec)}" aria-label="${b.name}: wait for the disk"${gone === boxId(id, b.rec, b.row) ? ' class="fw-lost"' : ""} disabled>${b.text}</button>`;
  };
  const lane = (r: (typeof RUNS)[number], who: string, row: number) =>
    `<div class="fw-lane"><span class="fw-who">${who}</span>${[1, 2, 3, 4].map((col) => `<span class="fw-cell">${box(r.id, r.boxes.find((b) => b.row === row && b.col === col))}</span>`).join("")}</div>`;
  const run = (r: (typeof RUNS)[number]) =>
    `<section><h3>${r.title}<span data-part="cost-${r.id}">${costHtml(s, r.id)}</span></h3>${["Coordinator", "Reno", "Elko"].map((who, i) => lane(r, who, i + 1)).join("")}</section>`;
  const choice = (o: string) => `<label><input type="radio" name="unknown" value="${o}"${s.unknown === o ? " checked" : ""} disabled><span>${o}</span></label>`;
  return `<div class="fw-key"><span><b class="fw-on">yes</b> forced: its writer waits for the disk</span><span><b class="fw-off">yes</b> not forced: a crash may lose it</span></div>
<div class="fw-runs">${RUNS.map(run).join("")}</div>
<fieldset class="fw-unknown"><legend>Asked about a move it has no record of, the coordinator answers</legend>${choice("abort")}${choice("commit")}</fieldset>
<div class="fw-verdict" data-part="verdict" aria-live="polite">${verdictHtml(s)}</div>`;
}
