// Above, a pile per batch: how often it has been written. Below, the files on
// disk now, as buttons as wide as the batches they hold.
import { BATCHES, LIMITS, best, crowded, done, follow, start, total, type State } from "./model.ts";

/** The best plan for three files, stopped where the fourth file has just arrived. */
export function opening(): State {
  const { plan } = best(3);
  let at = start(3);
  for (const step of plan) {
    at = follow(at, [step]);
    if (crowded(at) && at.times.length >= 7) break;
  }
  return at;
}

const words = ["no files", "one file", "two files", "three files", "four files", "five files", "six files", "seven files"];
const upper = (s: string): string => s[0].toUpperCase() + s.slice(1);

export function pilesHtml(s: State): string {
  return Array.from({ length: BATCHES }, (_, b) => {
    const n = s.times[b] ?? 0;
    // The brick on top is the last write; it stands out if the last step wrote it.
    const bricks = Array.from({ length: n }, (_, i) => `<i${i === 0 && b >= s.from ? ' class="mg-new"' : ""}></i>`);
    return `<span class="mg-pile">${bricks.join("")}</span>`;
  }).join("");
}

export function filesHtml(s: State): string {
  return s.files
    .map((size, i) => {
      const last = i === s.files.length - 1;
      const merged = s.files.slice(i).reduce((a, b) => a + b, 0);
      const what = `File of ${size} ${size === 1 ? "batch" : "batches"}`;
      return `<button type="button" class="mg-file" data-file="${i}" style="grid-column:span ${size}" aria-label="${last ? `${what}, the newest` : `${what}. Merge it with every newer file, ${merged} batches in all`}"${last ? " disabled" : ""}>${size}</button>`;
    })
    .join("");
}

export function scoreHtml(s: State): string {
  const t = total(s);
  return s.times.length ? `<b>${(t / s.times.length).toFixed(1)}</b> writes per batch<br>${t} in all` : "";
}

export function statusHtml(s: State, least?: number): string {
  if (crowded(s)) return `${upper(words[s.files.length] ?? "")}, and a read may open ${s.limit}. Tap a file to merge it with every newer one.`;
  if (!done(s)) return `${s.times.length} of ${BATCHES} batches written.`;
  const t = total(s);
  if (least === undefined) return "";
  return t === least ? `All 16 in, with ${t} writes. No plan needs fewer.` : `All 16 in, with ${t} writes. <button type="button" class="try" data-act="best">The best plan needs ${least}</button>.`;
}

export const nextLabel = (s: State): string => (s.times.length < BATCHES ? "Write a batch" : "Start over");

export function render(): string {
  const s = opening();
  const limits = LIMITS.map((k) => `<label><input type="radio" name="mg-limit" value="${k}"${k === s.limit ? " checked" : ""} disabled><span>${k === BATCHES ? "any" : k}</span></label>`).join("");
  return `<div class="mg-limit" role="radiogroup" aria-label="Files a read may open"><span>A read may open at most</span><span class="mg-set">${limits}</span><span>files</span></div>
<div class="mg-area"><div class="mg-score" data-part="score">${scoreHtml(s)}</div><div class="mg-piles" data-part="piles" role="img" aria-label="How often each batch has been written">${pilesHtml(s)}</div></div>
<div class="mg-files" data-part="files" role="group" aria-label="Files on disk, oldest first">${filesHtml(s)}</div>
<div class="mg-ends">files on disk, the oldest first</div>
<div class="mg-foot"><button type="button" class="mg-next" data-act="next" disabled>${nextLabel(s)}</button><span class="mg-status" data-part="status" aria-live="polite">${statusHtml(s)}</span></div>`;
}
