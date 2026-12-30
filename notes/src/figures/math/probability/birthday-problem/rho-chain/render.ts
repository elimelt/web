// The chain as the letter it is named after: a tail that runs into a loop.

import { chain } from "./model.ts";

const STEP = 45;
const Y = 112;
const LEFT = 26;
const LOOP = 78;
const NODE = 14;

export function render(): string {
  const { names, entrance, meeting } = chain("notes", 2);
  const loop = names.length - entrance;
  const last = names.length - 1;
  const center = LEFT + entrance * STEP + LOOP;
  const places = names.map((_, i): [number, number] => {
    if (i < entrance) return [LEFT + i * STEP, Y];
    const turn = Math.PI + (2 * Math.PI * (i - entrance)) / loop;
    return [center + LOOP * Math.cos(turn), Y + LOOP * Math.sin(turn)];
  });
  const arrow = (from: number, to: number): string => {
    const [x, y] = places[from];
    const [u, v] = places[to];
    const far = Math.hypot(u - x, v - y);
    const at = (d: number): string => `${(x + ((u - x) * d) / far).toFixed(1)} ${(y + ((v - y) * d) / far).toFixed(1)}`;
    return `<path d="M${at(from ? NODE + 2 : 24)}L${at(far - NODE - 3)}" marker-end="url(#pb-rho-head)"/>`;
  };
  const kind = (i: number): string => (i === entrance - 1 || i === last ? "rc-file" : i === entrance ? "rc-name" : i === meeting ? "rc-met" : "");
  const node = (label: string, i: number): string => {
    const [x, y] = places[i].map((v) => v.toFixed(1));
    return `<g class="${kind(i)}">${i ? `<circle cx="${x}" cy="${y}" r="${NODE}"/>` : ""}<text x="${x}" y="${y}">${label}</text></g>`;
  };
  const [mx, my] = places[meeting];
  const width = center + LOOP + NODE + 8;
  const label = `A chain of names. From the start: ${names.join(", ")}, and then ${names[entrance]} again, where the loop closes. ${names[entrance - 1]} and ${names[last]} are different files with the same name, ${names[entrance]}. The two pointers first meet at ${names[meeting]}.`;
  return `<svg viewBox="0 0 ${width.toFixed(0)} 208" role="img" aria-label="${label}">
<defs><marker id="pb-rho-head" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z"/></marker></defs>
<g class="rc-arrows">${names.map((_, i) => arrow(i, i === last ? entrance : i + 1)).join("")}</g>
${names.map(node).join("")}
<text class="rc-word" x="${LEFT + (entrance - 1) * STEP}" y="${Y + 34}">one name</text><text class="rc-word" x="${LEFT + (entrance - 1) * STEP}" y="${Y + 49}">from two files</text>
<text class="rc-word" x="${mx.toFixed(1)}" y="${(my - 24).toFixed(1)}">meeting point</text>
</svg>`;
}
