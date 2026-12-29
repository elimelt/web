import { STRIP, WIDTH, fullest, mayBeBlank, run, runs } from "./model.ts";

/** The erased slot in the first drawing: inside the longest run, not at its middle. */
export const START = 21;

const pct = (slots: number) => `${(slots / STRIP.length) * 100}%`;

export function stripHtml(slot: number, live: boolean): string {
  const blank = mayBeBlank(STRIP, slot);
  const cells = STRIP.map((taken, i) => {
    if (!taken) return `<i class="hw-slot"></i>`;
    const left = i === slot ? (blank ? " hw-blank" : " hw-mark") : " hw-key";
    return `<button type="button" class="hw-slot${left}" data-slot="${i}" tabindex="${i === slot ? 0 : -1}" aria-pressed="${i === slot}" aria-label="Erase the key in slot ${i + 1}"${live ? "" : " disabled"}></button>`;
  });
  const at = fullest(STRIP, slot);
  const lengths = runs(STRIP).map((n) => `<span style="width:${pct(n || 1)}">${n || ""}</span>`);
  return `<div class="hw-runs" aria-hidden="true">${lengths.join("")}</div><div class="hw-slots">${cells.join("")}</div>
<div class="hw-window" style="margin-left:${pct(at)};width:${pct(WIDTH)}"></div>`;
}

export function statusText(slot: number): string {
  const [a, b] = run(STRIP, slot);
  return mayBeBlank(STRIP, slot)
    ? `Any 16 slots around this one include a blank. It is in a run of ${b - a + 1}, and it <b>goes blank</b>.`
    : `These 16 slots are all taken. The erased one is in a run of ${b - a + 1}, and it <b>gets a mark</b>.`;
}

export function render(): string {
  return `<div data-part="strip">${stripHtml(START, false)}</div>
<p class="hw-status" data-part="status" aria-live="polite">${statusText(START)}</p>`;
}
