// The four rings between a program and the kernel, each a strip of slots that
// holds frame numbers. One loop receives, the other sends.

interface Loop {
  title: string;
  down: { name: string; what: string; slots: number[] };
  up: { name: string; what: string; slots: number[] };
  program: { doing: string; frames: number[] };
  kernel: { doing: string; frames: number[] };
}

/** Sixteen frames; every number is in exactly one place, and whoever holds it owns the frame. */
export const LOOPS: Loop[] = [
  {
    title: "Receiving",
    down: { name: "fill ring", what: "empty frames", slots: [2, 1, 0, 7] },
    up: { name: "RX ring", what: "packets", slots: [3, 4, 5] },
    program: { doing: "reads the packets", frames: [] },
    kernel: { doing: "copies one in", frames: [6] },
  },
  {
    title: "Sending",
    down: { name: "TX ring", what: "packets", slots: [12, 11, 10] },
    up: { name: "completion ring", what: "sent, empty again", slots: [15, 8] },
    program: { doing: "writes a packet", frames: [13, 14] },
    kernel: { doing: "sends one", frames: [9] },
  },
];

const W = 340;
const TOP = 62;
const SLOT = 27;
const SLOTS = 5;
const LOW = TOP + SLOT * SLOTS;
const H = LOW + 62;
const chip = (x: number, y: number, n: number, kind: string) => `<rect class="${kind}" x="${x}" y="${y}" width="34" height="21" rx="3"/><text class="xr-text xr-n" x="${x + 17}" y="${y + 15}">${n}</text>`;

function strip(x: number, slots: number[], down: boolean, full: boolean): string {
  const cells = Array.from({ length: SLOTS }, (_, i) => `<rect class="xr-slot" x="${x}" y="${TOP + i * SLOT}" width="42" height="${SLOT}"/>`).join("");
  // The oldest number is the one about to be taken, at the far end.
  const held = slots.map((n, i) => chip(x + 4, (down ? LOW - (slots.length - i) * SLOT : TOP + i * SLOT) + 3, n, full ? "xr-full" : "xr-empty")).join("");
  const mid = x + 21;
  const arrow = (y: number) => `<path class="xr-arrow" d="M${mid} ${down ? y : y + 14}V${down ? y + 12 : y + 2}m-4 ${down ? -4 : 4}l4 ${down ? 4 : -4}l4 ${down ? -4 : 4}"/>`;
  return cells + held + arrow(TOP - 18) + arrow(LOW + 4);
}

export function loopSvg(l: Loop): string {
  const sending = l.title === "Sending";
  const band = (y: number, who: string, does: { doing: string; frames: number[] }, ty: number) => `<rect class="xr-band" x="0" y="${y}" width="${W}" height="40"/><text class="xr-text" x="10" y="${ty}"><tspan class="xr-who">${who}</tspan> ${does.doing}</text>${does.frames.map((n, i) => chip(W - 44 - i * 40, ty - 15, n, sending ? "xr-full" : "xr-half")).join("")}`;
  const label = (x: number, anchor: string, r: { name: string; what: string }) => `<text class="xr-text xr-name" x="${x}" y="${TOP + 62}" text-anchor="${anchor}">${r.name}</text><text class="xr-text xr-what" x="${x}" y="${TOP + 80}" text-anchor="${anchor}">${r.what}</text>`;
  return `<svg class="xr-draw" viewBox="0 0 ${W} ${H}" role="img" aria-label="${l.title}: the program puts the numbers of ${l.down.what} into the ${l.down.name}, the kernel takes them out; the kernel puts the numbers of frames (${l.up.what}) into the ${l.up.name}, the program takes them out.">
${band(0, "Program", l.program, 25)}${band(H - 40, "Kernel", l.kernel, H - 15)}
${strip(94, l.down.slots, true, sending)}${strip(160, l.up.slots, false, !sending)}
${label(86, "end", l.down)}${label(210, "start", l.up)}
</svg>`;
}

export const render = (): string => LOOPS.map((l) => `<figure class="xr-loop"><figcaption class="xr-title">${l.title}</figcaption>${loopSvg(l)}</figure>`).join("\n") + `<p class="xr-key"><i class="xr-chip xr-full"></i> frame with a packet in it <i class="xr-chip xr-empty"></i> empty frame</p>`;
