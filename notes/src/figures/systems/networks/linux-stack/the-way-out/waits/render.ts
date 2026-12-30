// Recorded waits, drawn: a dot for every 120th part of the probes, on one linear scale.

import waits from "../../../../../../../content/systems/networks/linux-stack/the-way-out-experiments/waits.json" with { type: "json" };

export const ROWS = [
  { key: "fifo", name: "First come, first served" },
  { key: "priority", name: "The small packet goes first" },
  { key: "shaped", name: "It goes first, and the card’s own queue is kept short" },
] as const;
export const END = 12e3; // µs, the right edge

export const time = (us: number): string => (us < 1e3 ? `${us < 99.5 ? us.toFixed(0) : (us / 10).toFixed(0) + "0"} µs` : `${(us / 1e3).toFixed(1)} ms`);

export function render(): string {
  const rows = ROWS.map(({ key, name }) => {
    const { dots, p50 } = waits[key];
    // Dots are spread over the height by a fixed pattern, so that they don't hide each other.
    const marks = dots.map((us, i) => `<i style="left:${((us / END) * 100).toFixed(2)}%;top:${10 + ((i * 47) % 80)}%"></i>`).join("");
    return `<div class="ww-row"><p><span>${name}</span> <b>${time(p50)}</b></p><div class="ww-track">${marks}<s style="left:${((p50 / END) * 100).toFixed(2)}%"></s></div></div>`;
  }).join("\n");
  const ticks = [0, 4, 8].map((ms) => `<span style="left:${((ms * 1e5) / END).toFixed(1)}%">${ms}${ms ? " ms" : ""}</span>`).join("");
  return `${rows}<p class="ww-axis" aria-hidden="true">${ticks}</p>`;
}
