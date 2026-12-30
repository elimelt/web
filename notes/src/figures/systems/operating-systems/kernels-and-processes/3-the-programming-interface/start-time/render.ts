// The time to start /usr/bin/true against the parent's memory, drawn once at
// build time from the recorded runs. All on one linear scale.

import DATA from "./data.json" with { type: "json" };

interface Point { mib: number; fork: number; spawn: number; vfork: number }
const POINTS: Point[] = DATA.points;

const W = 480;
const H = 270;
const BOX = { left: 34, right: 108, top: 14, bottom: 40 };
const TOP = 30;
const x = (mib: number): number => BOX.left + (mib / 1024) * (W - BOX.left - BOX.right);
const y = (ms: number): number => H - BOX.bottom - (ms / TOP) * (H - BOX.top - BOX.bottom);
const n = (v: number): string => v.toFixed(1);

const line = (key: "fork" | "spawn" | "vfork"): string => `<path class="st-line st-${key}" fill="none" stroke="currentColor" d="M${POINTS.map((p) => `${n(x(p.mib))} ${n(y(p[key]))}`).join("L")}"/>${POINTS.map((p) => `<circle class="st-dot st-${key}" cx="${n(x(p.mib))}" cy="${n(y(p[key]))}" r="3.5"/>`).join("")}`;

export function render(): string {
  const last = POINTS[POINTS.length - 1];
  const first = POINTS[0];
  const ticksY = [0, 10, 20, 30].map((v) => `<path class="st-grid" d="M${BOX.left} ${n(y(v))}H${W - BOX.right}"/><text class="st-tick" x="${BOX.left - 7}" y="${n(y(v) + 4)}" text-anchor="end">${v}</text>`);
  const ticksX = [0, 256, 512, 768, 1024].map((v) => `<text class="st-tick" x="${n(x(v))}" y="${H - BOX.bottom + 18}" text-anchor="middle">${v}</text>`);
  const label = `Time to start a program against the parent's memory. fork and exec grow from ${first.fork.toFixed(1)} to ${last.fork.toFixed(1)} milliseconds between ${first.mib} MiB and 1 GiB. posix_spawn and vfork stay near 1 millisecond.`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
${ticksY.join("")}${ticksX.join("")}
<text class="st-tick" x="${n(x(512))}" y="${H - 4}" text-anchor="middle">MiB of memory the parent holds</text>
<text class="st-tick" x="${BOX.left + 6}" y="${n(y(TOP) - 4)}">ms to start true and see it exit</text>
${line("vfork")}${line("spawn")}${line("fork")}
<text class="st-name st-fork" x="${n(x(1024) + 10)}" y="${n(y(last.fork) + 1)}">fork, exec</text><text class="st-value" x="${n(x(1024) + 10)}" y="${n(y(last.fork) + 18)}">${last.fork.toFixed(1)} ms</text>
<text class="st-name st-spawn" x="${n(x(1024) + 10)}" y="${n(y(last.spawn) - 30)}">posix_spawn</text><text class="st-name st-spawn" x="${n(x(1024) + 10)}" y="${n(y(last.spawn) - 13)}">and vfork</text><text class="st-value" x="${n(x(1024) + 10)}" y="${n(y(last.spawn) + 4)}">${last.spawn.toFixed(1)} ms</text>
</svg>`;
}
