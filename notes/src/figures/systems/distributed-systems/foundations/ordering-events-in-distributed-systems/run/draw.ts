// The run as a drawing: a line for each machine, its events, the messages.
// Everything is drawn twice, once for a page and once for a phone, and the
// style sheet shows one of them.

import { EVENTS, MACHINES, MESSAGES, machineOf, type Pos } from "./model.ts";

export interface Frame { w: number; left: number; right: number; row: number; top: number; r: number }
export const FRAMES: Record<"page" | "phone", Frame> = {
  page: { w: 656, left: 50, right: 20, row: 66, top: 30, r: 13 },
  phone: { w: 350, left: 40, right: 14, row: 74, top: 28, r: 11 },
};

export const px = (f: Frame, x: number): number => Math.round((f.left + x * (f.w - f.left - f.right)) * 10) / 10;
export const unpx = (f: Frame, x: number): number => (x - f.left) / (f.w - f.left - f.right);
export const py = (f: Frame, id: string): number => f.top + machineOf(id) * f.row;
export const bottom = (f: Frame): number => f.top + (MACHINES.length - 1) * f.row;

export function linesSvg(f: Frame): string {
  return MACHINES.map((m, p) => {
    const y = f.top + p * f.row;
    return `<text class="or-machine" x="0" y="${y + 4.5}">${m}</text><line class="or-line" x1="${f.left - 14}" x2="${f.w}" y1="${y}" y2="${y}"/>`;
  }).join("");
}

/** A straight arrow from one circle's edge to another's. */
export function arrow(x1: number, y1: number, x2: number, y2: number, r: number, cls: string): string {
  const d = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / d, (y2 - y1) / d];
  const [ax, ay, bx, by] = [x1 + ux * r, y1 + uy * r, x2 - ux * (r + 2), y2 - uy * (r + 2)];
  const n = (v: number) => v.toFixed(1);
  const [hx, hy] = [bx - ux * 8, by - uy * 8];
  return `<g class="or-arrow ${cls}"><line x1="${n(ax)}" y1="${n(ay)}" x2="${n(hx)}" y2="${n(hy)}"/><path d="M${n(bx)} ${n(by)}L${n(hx - uy * 4)} ${n(hy + ux * 4)}L${n(hx + uy * 4)} ${n(hy - ux * 4)}Z"/></g>`;
}

export function messagesSvg(f: Frame, pos: Pos, cls: (from: string, to: string) => string): string {
  return MESSAGES.map(([s, r]) => arrow(px(f, pos[s]), py(f, s), px(f, pos[r]), py(f, r), f.r, cls(s, r))).join("");
}

export function eventsSvg(f: Frame, pos: Pos, cls: (id: string) => string, label: (id: string) => string, extra: (id: string) => string = () => ""): string {
  return EVENTS.map(({ id }) => {
    const at = Math.round(pos[id] * 100);
    return (
      `<g class="or-event ${cls(id)}" data-id="${id}" transform="translate(${px(f, pos[id])} ${py(f, id)})" tabindex="0" role="slider" ` +
      `aria-label="${label(id)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${at}">` +
      `<circle class="or-hit" r="22"/><circle class="or-dot" r="${f.r}"/><text class="or-name" y="4.5">${id}</text>${extra(id)}</g>`
    );
  }).join("");
}

export const both = (draw: (f: Frame, name: "page" | "phone") => string): string =>
  (["page", "phone"] as const).map((name) => draw(FRAMES[name], name)).join("");
