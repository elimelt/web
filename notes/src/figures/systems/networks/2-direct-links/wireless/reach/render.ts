// The plane: A's reach, B's reach, and what lies in one but not in the other.

import { H, R, START, W, dist, hiddenShare, judge, type Case, type Name, type P, type Plan } from "./model.ts";

const n = (x: number): string => String(Math.round(x * 10) / 10);
const at = (p: P): string => `${n(p.x)} ${n(p.y)}`;

/** Inside the circle around `a`, outside the one around `b`. */
function crescent(a: P, b: P, cross: [P, P]): string {
  return `M${at(cross[0])}A${R} ${R} 0 1 0 ${at(cross[1])}A${R} ${R} 0 0 1 ${at(cross[0])}Z`;
}

function zones({ A, B }: Plan): string {
  const d = dist(A, B);
  const [ux, uy] = [(B.x - A.x) / d, (B.y - A.y) / d];
  const circle = (p: P, cls: string) => `<circle class="${cls}" cx="${n(p.x)}" cy="${n(p.y)}" r="${R}"/>`;
  if (d >= 2 * R) return circle(A, "rr-only-a") + circle(B, "rr-only-b");
  const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
  const h = Math.sqrt(R * R - (d * d) / 4);
  const up: P = { x: mid.x + uy * h, y: mid.y - ux * h };
  const down: P = { x: mid.x - uy * h, y: mid.y + ux * h };
  const word = (p: P, lines: string[]) => `<text class="rr-word" x="${n(p.x)}" y="${n(p.y)}">${lines.map((l, i) => `<tspan x="${n(p.x)}" dy="${i ? "1.2em" : "0"}">${l}</tspan>`).join("")}</text>`;
  const roomy = d >= 84;
  // High in each crescent, so that its middle is free for a station.
  const [off, up1] = [57, ux < 0 ? -1 : 1];
  const out = Math.sqrt(R * R - off * off);
  const side = (s: number): P => ({ x: mid.x + s * ux * out + up1 * uy * off, y: mid.y + s * uy * out - up1 * ux * off - 7 });
  return `<path class="rr-only-a" d="${crescent(A, B, [up, down])}"/><path class="rr-only-b" d="${crescent(B, A, [down, up])}"/>
${circle(A, "rr-reach rr-a")}${circle(B, "rr-reach rr-b")}
${roomy ? word(side(-1), ["hears A,", "can’t reach B"]) + word(side(1), ["reaches B,", "can’t hear A"]) : ""}${word({ x: mid.x, y: mid.y - 64 }, ["hears A,", "reaches B"])}`;
}

function arrow(a: P, b: P, cls: string): string {
  const d = dist(a, b);
  if (d < 40) return "";
  const [ux, uy] = [(b.x - a.x) / d, (b.y - a.y) / d];
  const [x1, y1, x2, y2] = [a.x + ux * 14, a.y + uy * 14, b.x - ux * 16, b.y - uy * 16];
  return `<g class="${cls}"><path class="rr-line" d="M${n(x1)} ${n(y1)}L${n(x2 - ux * 6)} ${n(y2 - uy * 6)}"/><path class="rr-tip" d="M${n(x2)} ${n(y2)}L${n(x2 - ux * 9 - uy * 5)} ${n(y2 - uy * 9 + ux * 5)}L${n(x2 - ux * 9 + uy * 5)} ${n(y2 - uy * 9 - ux * 5)}Z"/></g>`;
}

const ROLE: Record<Name, string> = { A: "A, sending to B", B: "B, the receiver", C: "C, about to send" };

export function drawing(plan: Plan, live = false): string {
  const c = judge(plan);
  const nodes = (["A", "B", "C"] as Name[])
    .map((k) => {
      const p = plan[k];
      const grip = live ? ` tabindex="0" role="button" aria-label="${ROLE[k]}. Arrow keys move it."` : "";
      return `<g class="rr-node rr-${k}" data-node="${k}"${grip}><circle class="rr-grab" cx="${n(p.x)}" cy="${n(p.y)}" r="21"/><circle class="rr-dot" cx="${n(p.x)}" cy="${n(p.y)}" r="11"/><text x="${n(p.x)}" y="${n(p.y + 4.4)}">${k}</text></g>`;
    })
    .join("");
  const lost = c === "hidden" ? `<circle class="rr-lost" cx="${n(plan.B.x)}" cy="${n(plan.B.y)}" r="16"/>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" role="${live ? "group" : "img"}" aria-label="A sends to B. ${SAY[c]}">${zones(plan)}${c === "cut" ? "" : arrow(plan.A, plan.B, "rr-from-a")}${c === "hidden" ? arrow(plan.C, plan.B, "rr-from-c") : ""}${lost}${nodes}</svg>`;
}

export const SAY: Record<Case, string> = {
  hidden: "C hears nothing and sends. Its signal reaches B too, and A’s frame is lost.",
  heard: "C hears A and waits. A’s frame is safe.",
  exposed: "C hears A and waits, though its own signal wouldn’t reach B.",
  far: "C can’t hear A, and B can’t hear C. Both can send.",
  cut: "B is out of A’s reach. Nothing that A sends arrives.",
};

export function share(plan: Plan): string {
  return `A can’t be heard in <b>${Math.round(100 * hiddenShare(dist(plan.A, plan.B)))}%</b> of the area from which B can be disturbed.`;
}

export function render(): string {
  return `<div class="rr-plane" data-part="plane">${drawing(START)}</div>
<p class="rr-say"><span data-part="say" class="rr-${judge(START)}" aria-live="polite">${SAY[judge(START)]}</span> <span class="rr-share" data-part="share">${share(START)}</span></p>`;
}
