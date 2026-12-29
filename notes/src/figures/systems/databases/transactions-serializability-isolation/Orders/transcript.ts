// The two sessions side by side, time running down, one row to a statement. Used by both figures.

import { esc } from "#lib/format.ts";
import { NAME, other, type Kind, type Run, type Step } from "./model.ts";

const WORD: Record<Kind, [string, string][]> = {
  oncall: [["SELECT", "UPDATE"], ["SELECT", "UPDATE"]],
  counter: [["SELECT", "UPDATE"], ["SELECT", "UPDATE"]],
  transfer: [["UPDATE a", "UPDATE b"], ["SELECT a", "SELECT b"]],
  booking: [["SELECT", "INSERT"], ["SELECT", "INSERT"]],
};

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function result(kind: Kind, r: Run, s: Step): string {
  const me = NAME[s.who];
  if (s.did === "gone") return "never runs";
  if (s.error) return s.error === "40001" ? "fails: could not serialize" : "fails: deadlock";
  if (s.did === "commit") return "";
  if (s.did === "none") return kind === "oncall" ? "skipped, only one left" : "skipped, room taken";
  if (s.did === "read") {
    if (kind === "oncall") return `sees ${s.rows!.map(cap).join(", ") || "nobody"}`;
    if (kind === "counter") return `n = ${s.rows![0]}`;
    if (kind === "booking") return s.rows!.length ? "sees a booking" : "sees no booking";
    return `= ${s.rows![0]}`;
  }
  if (kind === "oncall") return `${me} goes off call`;
  if (kind === "booking") return `${me}, room 1 at 9`;
  if (kind === "transfer") return s.n ? "+ 40" : "− 40";
  const read = r.steps.find((x) => x.who === s.who && x.rows)!.rows![0];
  return `n = ${Number(read) + 1}`;
}

/** Why a statement had to wait. One sent behind another that waits only has to queue. */
function wait(r: Run, i: number): string {
  const s = r.steps[i];
  if (!s.waited) return "";
  const before = r.steps.slice(0, i).reverse().find((x) => x.who === s.who);
  if (before?.waited && (before.until === undefined || before.until > i)) return "queues behind it";
  const by = other(s.who);
  const end = s.until === undefined ? undefined : r.steps[s.until];
  return end?.did === "commit" ? `waits for ${NAME[by]}’s COMMIT` : `waits for ${NAME[by]}`;
}

export const heads = (): string => (["A", "B"] as const).map((w) => `<span class="tx-head tx-${w}">${NAME[w]}</span>`).join("");

/** between(i) may put something on the line between step i and the next. */
export function transcript(kind: Kind, r: Run, between: (i: number) => string = () => ""): string {
  return r.steps
    .map((s, i) => {
      const word = s.n === 2 ? "COMMIT" : WORD[kind][s.who === "A" ? 0 : 1][s.n];
      const w = wait(r, i);
      const cls = [s.did === "gone" || s.did === "none" ? "tx-off" : "", s.error ? "tx-fail" : ""].join(" ");
      return `<li class="tx-step tx-${s.who} ${cls}" data-key="${s.who}${s.n}" style="grid-row:${i + 1}"><span class="tx-who">${NAME[s.who]}: </span><code>${esc(word)}</code>${w ? ` <span class="tx-wait">${w}</span>` : ""} <span class="tx-out">${esc(result(kind, r, s))}</span>${between(i)}</li>`;
    })
    .join("");
}
