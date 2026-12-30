import { axisHtml, lanesHtml, at, type Piece } from "../shared/lanes.ts";
import { DUE, LONGEST, NAMES, SHORTEST, SPAN, finish, run } from "./model.ts";

const ROLE = ["first in priority", "second", "last"];

export function board(radio: number, inherit: boolean): string {
  const ticks = run(radio, inherit);
  const end = finish(ticks);
  const lanes = NAMES.map((name, task) => {
    // Only the radio could have waited: the bus job needs what the weather job does with the lock.
    const pieces: Piece[] = [];
    ticks.forEach((x, t) => {
      if (x.task !== task) return;
      const look = `${task === 1 && t < end ? "wait" : "plain"}${x.locked ? " lw-locked" : ""}`;
      const last = pieces[pieces.length - 1];
      if (last?.end === t && last.look === look) last.end++;
      else pieces.push({ start: t, end: t + 1, look });
    });
    const waiting = task ? "" : `<b class="lw-wait" style="left:${at(2, SPAN)};width:${at(end - 4, SPAN)}"></b>${end > DUE ? `<span class="lw-late" style="left:${at(end, SPAN)}">late</span>` : ""}`;
    return { name, detail: ROLE[task], pieces, extra: waiting };
  });
  const line = `<b class="lw-due${end > DUE ? " lw-bad" : ""}" style="left:${at(DUE, SPAN)}"></b>`;
  return lanesHtml(lanes, SPAN, line) + axisHtml([2, DUE, 20], SPAN, (t) => (t === 2 ? "bus ready" : t === DUE ? "bus due" : "20 ms"));
}

export const say = (radio: number, inherit: boolean): string => {
  const wait = finish(run(radio, inherit)) - 4;
  return `The bus job waits <b>${wait} ms</b> for the lock.`;
};

export const render = (radio: number, inherit: boolean): string =>
  `<div class="rt-lanes" data-part="board">${board(radio, inherit)}</div>
<p class="lw-say" data-part="say">${say(radio, inherit)}</p>
<div class="lw-set"><label>Radio job <input type="range" name="radio" min="${SHORTEST}" max="${LONGEST}" value="${radio}" disabled> <output data-part="length">${radio} ms</output></label><label><input type="checkbox" name="inherit"${inherit ? " checked" : ""} disabled> priority inheritance</label></div>
<p class="lw-key"><span class="rt-swatch lw-locked"></span>holds the lock <span class="rt-swatch rt-wait"></span>could have waited</p>`;
