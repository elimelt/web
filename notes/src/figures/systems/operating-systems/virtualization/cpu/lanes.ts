// Three lanes, side by side: whoever is running is on the left, whoever has to
// be asked is further right. One row is one step, and its line joins the next.

export const LANE_X = [16, 80, 144] as const;
export type Lane = 0 | 1 | 2;
export const ROW = 34;

/** The path of one step: down lane `from`, across to `to`, back to `then`. */
export function track(from: Lane, to: Lane, then: Lane, cls: string): string {
  const [a, b, c] = [LANE_X[from], LANE_X[to], LANE_X[then]];
  const rails = LANE_X.map((x) => `<line class="ln-rail" x1="${x}" x2="${x}" y1="0" y2="${ROW}"/>`).join("");
  if (from === to) return svg(`${rails}<path d="M${a} 0V${ROW}"/>`, cls);
  const stops = LANE_X.filter((x) => x > Math.min(a, b) && x < b).map((x) => `<circle cx="${x}" cy="10" r="2.5"/>`).join("");
  return svg(`${rails}<path d="M${a} 0V10H${b}V${ROW - 10}H${c}V${ROW}"/>${stops}<rect class="ln-stop" x="${b - 5}" y="7" width="10" height="${ROW - 14}" rx="3"/>`, cls);
}

const svg = (body: string, cls: string): string => `<svg class="ln-track ${cls}" viewBox="0 0 160 ${ROW}" width="160" height="${ROW}" aria-hidden="true">${body}</svg>`;

export const heads = (names: readonly [string, string, string]): string =>
  `<span class="ln-heads" aria-hidden="true">${names.map((n, i) => `<b class="ln-h${i}" style="left:${LANE_X[i]}px">${n}</b>`).join("")}</span>`;
