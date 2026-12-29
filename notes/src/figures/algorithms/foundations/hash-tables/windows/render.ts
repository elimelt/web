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
    ? `Any 16 slots around this one include a blank. It is in a run of ${b - a + 1}, and it <b>goes blank</b>.`
    : `These 16 slots are all taken. The erased one is in a run of ${b - a + 1}, and it <b>gets a mark</b>.`;
}

/** What a screen reader says of the slider's place. */
export const spoken = (slot: number): string => `slot ${slot + 1}, ${mayBeBlank(STRIP, slot) ? "goes blank" : "gets a mark"}`;

export function render(): string {
  return `<div data-part="strip" aria-hidden="true">${stripHtml(START)}</div>
<input class="hw-slider" name="slider" type="range" min="0" max="${STRIP.length - 1}" value="${START}" style="--slot:${pct(1)}" aria-label="The slot to erase" aria-valuetext="${spoken(START)}" disabled>
<p class="hw-status" data-part="status" aria-live="polite">${statusText(START)}</p>`;
}
