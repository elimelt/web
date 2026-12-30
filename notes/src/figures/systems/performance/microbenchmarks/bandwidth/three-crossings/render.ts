// The lines that cross between core and memory for eight elements of a copy.

interface Trip { kind: "r" | "f" | "w"; array: string; words: string; out: boolean }
const W = 340;
const LEFT = 62;
const RIGHT = 278;
const CELL = 11;
const STEP = 52;

const TRIPS: Record<"ordinary" | "streaming", Trip[]> = {
  ordinary: [
    { kind: "r", array: "a", words: "a, read", out: false },
    { kind: "f", array: "c", words: "c, old values", out: false },
    { kind: "w", array: "c", words: "c, new values", out: true },
  ],
  streaming: [
    { kind: "r", array: "a", words: "a, read", out: false },
    { kind: "w", array: "c", words: "c, new values", out: true },
  ],
};

function trip(t: Trip, i: number): string {
  const y = 44 + i * STEP;
  const x0 = (LEFT + RIGHT) / 2 - 4 * CELL;
  const cells = Array.from({ length: 8 }, (_, c) => `<rect class="bc-cell" x="${x0 + c * CELL}" y="${y - 8}" width="${CELL}" height="15"/>`).join("");
  const from = t.out ? LEFT + 8 : RIGHT - 8;
  const to = t.out ? RIGHT - 8 : LEFT + 8;
  const d = t.out ? -1 : 1;
  return `<g class="bc-${t.kind}"><path fill="none" class="bc-way" d="M${from} ${y}H${to}"/><path class="bc-tip" d="M${to} ${y}l${d * 9} -5v10z"/>${cells}</g>
<text x="${W / 2}" y="${y + 23}" text-anchor="middle">${t.words}</text>`;
}

export function panel(kind: "ordinary" | "streaming"): string {
  const trips = TRIPS[kind];
  const h = 34 + 3 * STEP;
  const side = (x: number, words: string): string => `<rect class="bc-end" x="${x}" y="18" width="56" height="${h - 24}" rx="4"/><text class="bc-name" x="${x + 28}" y="${h / 2 + 10}" text-anchor="middle">${words}</text>`;
  return `<figure><figcaption>${kind === "ordinary" ? "Copy with ordinary stores: three lines" : "Copy with streaming stores: two lines"}</figcaption>
<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${trips.map((t) => `${t.out ? "To" : "From"} memory: ${t.words}`).join(". ")}">
${side(2, "caches")}${side(W - 58, "memory")}${trips.map(trip).join("\n")}</svg></figure>`;
}

export const render = (): string => panel("ordinary") + panel("streaming");
