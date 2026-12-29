// Three machines, the tasks on them tip to tail, and what waits below at the same scale.

import { CAP, fits, free, GB, MACHINES, place, TASKS, totalFree, type Places, type Size } from "./model.ts";
import { TEAMS } from "../shared-box/draw.ts";

const U = 13.5;
const BOX = CAP[0] * U;
const GAP = 18;
const TOP = 20;
const TRAY = TOP + BOX + 46;
export const W = MACHINES * BOX + (MACHINES - 1) * GAP;
export const H = TRAY + U + 2;

export const OPENING: Places = place("first");
export const nextWaiting = (places: Places): number => places.indexOf(-1);

const amount = ([c, m]: Size): string => `${c} CPU${c === 1 ? "" : "s"} and ${m * GB} GB`;

function taskSvg(i: number, x: number, y: number, picked: boolean, where: string): string {
  const { team, size } = TASKS[i];
  return `<g class="dm-task dm-t${team}${picked ? " dm-picked" : ""}" data-task="${i}" role="button" tabindex="0" aria-pressed="${picked}" aria-label="A task of ${TEAMS[team]}, ${amount(size)}, ${where}"><rect x="${(x + 1).toFixed(1)}" y="${(y + 1).toFixed(1)}" width="${size[0] * U - 2}" height="${size[1] * U - 2}" rx="1.5"/></g>`;
}

export function svgFor(places: Places, picked: number): string {
  let out = "";
  const lifted = picked < 0 ? places : places.with(picked, -1);
  for (let m = 0; m < MACHINES; m++) {
    const x0 = m * (BOX + GAP);
    const open = picked >= 0 && places[picked] !== m && fits(TASKS[picked].size, free(lifted, m));
    const grid = Array.from({ length: CAP[0] - 1 }, (_, k) => (k + 1) * U)
      .map((d) => `M${x0 + d} ${TOP}v${BOX}M${x0} ${TOP + d}h${BOX}`)
      .join("");
    const [w, h] = free(places, m);
    const room = w && h ? `<rect class="dm-room${open ? " dm-open" : ""}" x="${x0 + (CAP[0] - w) * U}" y="${TOP}" width="${w * U}" height="${h * U}"/>` : "";
    out += `<g class="dm-machine${open ? " dm-open" : ""}" data-machine="${m}" role="button" tabindex="0" aria-label="Machine ${m + 1}, ${amount([w, h])} free${open ? ", the picked task fits" : ""}"><rect x="${x0}" y="${TOP}" width="${BOX}" height="${BOX}"/>${room}<path d="${grid}"/></g>`;
    let [c, g] = [0, 0];
    places.forEach((p, i) => {
      if (p !== m) return;
      const size = TASKS[i].size;
      out += taskSvg(i, x0 + c * U, TOP + BOX - (g + size[1]) * U, i === picked, `on machine ${m + 1}`);
      c += size[0];
      g += size[1];
    });
    out += `<text x="${x0}" y="13">machine ${m + 1}</text><text x="${x0}" y="${TOP + BOX + 15}">${w || h ? `${w} CPUs, ${h * GB} GB` : "full"}</text>`;
  }
  let x = 0;
  const waiting = TASKS.flatMap((_, i) => (places[i] < 0 ? [i] : []));
  for (const i of waiting) {
    out += taskSvg(i, x, TRAY, i === picked, "waiting");
    x += TASKS[i].size[0] * U + 8;
  }
  return `${out}<text x="0" y="${TRAY - 7}">${waiting.length ? "waiting" : "nothing waits"}</text>`;
}

export function readout(places: Places): string {
  const waiting = nextWaiting(places);
  if (waiting < 0) return `<b>All seven tasks run.</b>`;
  const { team, size } = TASKS[waiting];
  const total = totalFree(places);
  const left = places.filter((p) => p < 0).length;
  const somewhere = Array.from({ length: MACHINES }, (_, m) => m).some((m) => fits(size, free(places, m)));
  const who = left > 1 ? `${left} tasks wait. The first, from ${team ? "search" : "the builds"},` : `One task of ${team ? "search" : "the builds"} waits. It`;
  return `${who} needs ${amount(size)}. Free on the three machines together: ${amount(total)}. <b>${somewhere ? "There is a machine it fits on." : "No machine has room for it."}</b>`;
}

export function render(): string {
  return `<svg viewBox="0 0 ${W} ${H}" data-part="svg" role="group" aria-label="Three machines, each as a square: its width is 8 CPUs and its height 32 GB">${svgFor(OPENING, nextWaiting(OPENING))}</svg>
<p class="dm-readout" data-part="readout" aria-live="polite">${readout(OPENING)}</p>
<p class="dm-foot"><span class="dm-key"><i class="dm-t0"></i> builds <i class="dm-t1"></i> search <i class="dm-free"></i> free. Width is CPUs, height is memory.</span> <button type="button" name="again" disabled>Put them back</button></p>`;
}
