// Gate symbols, wires and names as SVG. Each symbol is placed by the middle of
// its left side; y runs down. Sizes are in viewBox units, where text is 14.

const n = (v: number) => +v.toFixed(1);

export const wire = (d: string, cls = ""): string => `<path class="sv-wire ${cls}" d="${d}"/>`;
export const dot = (x: number, y: number, cls = ""): string => `<circle class="sv-dot ${cls}" cx="${x}" cy="${y}" r="3"/>`;
export const name = (x: number, y: number, text: string, cls = ""): string => `<text class="sv-name ${cls}" x="${x}" y="${y}">${text}</text>`;

export const and = (x: number, y: number, w = 46, h = 42): string => `<path class="sv-gate" d="M${x},${y - h / 2} H${n(x + w - h / 2)} a${h / 2},${h / 2} 0 0 1 0,${h} H${x} Z"/>`;

/** Its inputs, at y ± h/4, meet the hollow side w * 0.09 to the right of x. */
export const or = (x: number, y: number, w = 50, h = 42): string =>
  `<path class="sv-gate" d="M${x},${y - h / 2} Q${n(x + w * 0.62)},${y - h / 2} ${x + w},${y} Q${n(x + w * 0.62)},${y + h / 2} ${x},${y + h / 2} Q${n(x + w * 0.25)},${y} ${x},${y - h / 2} Z"/>`;

/** 32 wide with its bubble. */
export const not = (x: number, y: number): string => `<path class="sv-gate" d="M${x},${y - 13} L${x + 24},${y} L${x},${y + 13} Z"/><circle class="sv-gate" cx="${x + 28}" cy="${y}" r="4"/>`;
