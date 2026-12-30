import { STRIP, WIDTH, fullest, mayBeBlank, run, runs } from "./model.ts";

/** The erased slot in the first drawing: inside the longest run, not at its middle. */
export const START = 21;

const pct = (slots: number) => `${(slots / STRIP.length) * 100}%`;

export function stripHtml(slot: number): string {
  const blank = mayBeBlank(STRIP, slot);
  const cells = STRIP.map((taken, i) => {
    if (!taken) return `<i class="hw-slot"></i>`;
    const left = i === slot ? (blank ? " hw-blank" : " hw-mark") : " hw-key";
    return `<i class="hw-slot${left}" data-slot="${i}"></i>`;
  });
  const at = fullest(STRIP, slot);
  const lengths = runs(STRIP).map((n) => `<span style="width:${pct(n || 1)}">${n || ""}</span>`);
  return `<div class="hw-runs">${lengths.join("")}</div><div class="hw-slots">${cells.join("")}</div>
<div class="hw-window" style="margin-left:${pct(at)};width:${pct(WIDTH)}"></div>`;
}

export function statusText(slot: number): string {
  const [a, b] = run(STRIP, slot);
  return mayBeBlank(STRIP, slot)
    ? `The deleted key is in a run of ${b - a + 1}. Every window of 16 over its slot includes an empty one, so the slot <b>is emptied</b>.`
    : `The deleted key is in a run of ${b - a + 1}. All 16 slots of the window shown are taken, so its slot <b>gets a tombstone</b>.`;
}

/** What a screen reader says of the slider's place. */
export const spoken = (slot: number): string => `slot ${slot + 1}, ${mayBeBlank(STRIP, slot) ? "is emptied" : "gets a tombstone"}`;

export function render(): string {
  return `<div data-part="strip" aria-hidden="true">${stripHtml(START)}</div>
<input class="hw-slider" name="slider" type="range" min="0" max="${STRIP.length - 1}" value="${START}" style="--slot:${pct(1)}" aria-label="The key to delete" aria-valuetext="${spoken(START)}" disabled>
<p class="hw-status" data-part="status" aria-live="polite">${statusText(START)}</p>`;
}
