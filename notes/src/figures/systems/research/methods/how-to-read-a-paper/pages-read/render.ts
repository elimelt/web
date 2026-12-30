import { PAGES, TOTAL, WAYS, reads, wordsRead, type Line, type Way } from "./model.ts";

const LABELS: Record<number, string> = { 1: "Abstract", 2: "Intro", 24: "Conclusion", 25: "References" };
const NAMES: Record<Way, string> = { first: "First pass", top: "From the top to page 4" };

const count = (n: number) => n.toLocaleString("en-US");

export function status(way: Way): string {
  const share = `<b>${count(wordsRead(way))} words</b> of ${count(TOTAL)}`;
  if (way === "first") return `${share}, the conclusion among them, and a glance at the references.`;
  return `${share}, and you haven't seen how it ends or what it builds on.`;
}

/** One path for all lines of a page that every way of reading treats alike. */
function paths(lines: Line[]): string {
  const groups = new Map<string, string>();
  for (const line of lines) {
    const name = WAYS.map((way) => `${way}-${reads(way, line)}`).filter((c) => !c.endsWith("skip")).join(" ");
    groups.set(name, `${groups.get(name) ?? ""}M${line.x0} ${line.y}H${line.x1}`);
  }
  return [...groups].map(([name, d]) => `<path class="${name}" d="${d}"/>`).join("");
}

const sheet = (lines: Line[], i: number) =>
  `<li><svg viewBox="40 60 528 684" aria-hidden="true">${paths(lines)}</svg><span class="pr-number">${i + 1}</span>${
    LABELS[i + 1] ? `<span class="pr-label">${LABELS[i + 1]}</span>` : ""
  }</li>`;

export function render(): string {
  const choice = (way: Way) =>
    `<label><input type="radio" name="pages-read" value="${way}" disabled${way === "first" ? " checked" : ""}><span>${NAMES[way]}</span></label>`;
  return `<fieldset class="pr-ways"><legend>What you read</legend>${WAYS.map(choice).join("")}</fieldset>
<ol class="pr-pages" aria-hidden="true">${PAGES.map(sheet).join("")}</ol>
<div class="pr-status" aria-live="polite">${WAYS.map((way) => `<p class="pr-${way}">${status(way)}</p>`).join("")}</div>`;
}
