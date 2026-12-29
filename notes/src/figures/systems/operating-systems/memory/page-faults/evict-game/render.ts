// Markup of the eviction game: the references on top, a row of faults for each
// player below, and the three frames as the buttons that choose a victim.

import { REFS, type State, lru, opt, play } from "./model.ts";

export const LRU = play(lru);
export const OPT = play(opt());

/** The reference string, hidden after `at` unless the reader peeks. */
export function refsHtml(at: number, peek: boolean): string {
  const cells = [...REFS].map((p, i) => `<i class="${i === at ? "eg-now" : i > at ? "eg-later" : ""}">${i <= at || peek ? p : "·"}</i>`).join("");
  return `<div class="eg-line eg-refs"><span>bzip2 uses</span><span class="eg-cells" aria-hidden="true">${cells}</span><span></span></div>`;
}

export function playerHtml(name: string, s: State): string {
  const cells = [...REFS].map((_, i) => {
    const m = s.marks[i];
    return !m ? "<i></i>" : m.fault ? `<i class="eg-fault">${m.victim ?? ""}</i>` : `<i class="eg-hit"></i>`;
  });
  return `<div class="eg-line"><span>${name}</span><span class="eg-cells" aria-hidden="true">${cells.join("")}</span><span class="eg-n"><b>${s.faults}</b> <small>fault${s.faults === 1 ? "" : "s"}</small></span></div>`;
}

export function askHtml(s: State): string {
  if (s.at < REFS.length) return `<b>${REFS[s.at]}</b> is needed and all three frames are taken. Which page goes?`;
  const n = s.faults;
  const against = n < LRU.faults ? `${LRU.faults - n} fewer than LRU` : n > LRU.faults ? `${n - LRU.faults} more than LRU` : "the same as LRU";
  return n === OPT.faults ? `${n} faults: no choice of pages does better.` : `${n} faults, ${against}. The fewest possible is ${OPT.faults}.`;
}

export const framesHtml = (s: State): string =>
  s.frames.map((p, i) => `<button type="button" data-frame="${i}" aria-label="Give up page ${p}"${s.at < REFS.length ? "" : " disabled"}>${p}</button>`).join("");

export const boardHtml = (s: State | null, peek: boolean): string => {
  const over = !s || s.at === REFS.length;
  return refsHtml(s?.at ?? REFS.length, peek) + (s ? playerHtml("you", s) : "") + (over ? playerHtml("LRU", LRU) + playerHtml("best possible", OPT) : "");
};

export function render(): string {
  return `<div class="eg-play" data-part="play" hidden><div class="eg-frames" data-part="frames"></div><p data-part="ask" aria-live="polite"></p></div>
<div data-part="board">${boardHtml(null, true)}</div>
<div class="eg-foot"><p>An orange cell is a fault, and its letter the page given up for it.</p><span data-part="tools" hidden><label><input type="checkbox" name="peek"> show what comes next</label><button type="button" data-part="again">Start again</button></span></div>`;
}
