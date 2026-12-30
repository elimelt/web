import { IDEAS } from "./data.ts";

/** The longest bar takes 60% of the row; the labels need the rest. */
const FULL = Math.max(...IDEAS.map((d) => d.rise)) / 0.6;

export const render = (): string =>
  `<ul>${IDEAS.map((d) => `<li><span class="iw-name">${d.without}</span><span class="iw-bar"><i style="width:${((d.rise / FULL) * 100).toFixed(1)}%"></i><b>${d.shown}</b><small>${d.source}</small></span></li>`).join("")}</ul><p class="iw-note">Rise in normalised entropy against the better choice in the same experiment of the paper. The experiments differ, so the bars can’t be added.</p>`;
