import { MAX, TRIPS, reading } from "./model.ts";

export const START = 200;
interface Frame { w: number; zero: number; scale: number }
export const FRAMES: Record<"page" | "phone", Frame> = {
  page: { w: 656, zero: 330, scale: 0.2 },
  phone: { w: 350, zero: 118, scale: 0.1 },
};
const TOP = 34;
const LOW = 128;
const ROW = 21;
export const HEIGHT = LOW + 34 + ROW * TRIPS.length;

const n = (v: number) => v.toFixed(1);
const signed = (v: number) => (Math.round(v) < 0 ? `−${Math.abs(Math.round(v))}` : `${Math.round(v)}`);

export function drawing(f: Frame, behind: number): string {
  const x = (us: number) => f.zero + us * f.scale;
  const trips = TRIPS.map((t, k) => {
    const at = reading(t.delay, behind);
    const wrong = at <= 0;
    const y = LOW + 30 + (TRIPS.length - 1 - k) * ROW;
    const [dx, dy] = [x(at) - x(0), LOW - TOP];
    const d = Math.hypot(dx, dy);
    const [ux, uy] = [dx / d, dy / d];
    const [hx, hy] = [x(at) - ux * 9, LOW - uy * 9];
    return (
      `<g class="oc-trip${wrong ? " oc-wrong" : ""}"><line x1="${n(x(0) + ux * 6)}" y1="${n(TOP + uy * 6)}" x2="${n(hx)}" y2="${n(hy)}"/>` +
      `<path d="M${n(x(at))} ${LOW - 1}L${n(hx - uy * 4)} ${n(hy + ux * 4)}L${n(hx + uy * 4)} ${n(hy - ux * 4)}Z"/>` +
      `<line class="oc-lead" x1="${n(x(at))}" x2="${n(x(at))}" y1="${LOW + 3}" y2="${y - 4}"/><line class="oc-lead" x1="${n(x(at))}" x2="${n(x(at) + 6)}" y1="${y - 4}" y2="${y - 4}"/>` +
      `<text x="${n(x(at) + 10)}" y="${y}"><tspan class="oc-read">${signed(at)} µs</tspan>  ${t.name}, ${Math.round(t.km)} km</text></g>`
    );
  }).join("");
  return (
    `<text class="oc-side" x="${f.w}" y="${TOP - 12}">San Francisco's clock</text><text class="oc-side" x="${f.w}" y="${LOW - 9}">the other city's</text>` +
    `<line class="oc-line" x1="0" x2="${f.w}" y1="${TOP}" y2="${TOP}"/><line class="oc-line" x1="0" x2="${f.w}" y1="${LOW}" y2="${LOW}"/>` +
    `<line class="oc-zero" x1="${f.zero}" x2="${f.zero}" y1="${TOP}" y2="${LOW}"/>` +
    `<circle class="oc-dot" cx="${f.zero}" cy="${TOP}" r="5"/><text class="oc-now" x="${f.zero}" y="${TOP - 12}">sent at 0</text>` +
    trips
  );
}

export const LABEL = "Signals at the speed of light from San Francisco to four cities, placed by what the clocks at both ends read";

export function footText(behind: number): string {
  const wrong = TRIPS.filter((t) => reading(t.delay, behind) <= 0).map((t) => t.name);
  if (!wrong.length) return "Every signal arrives after it was sent.";
  const list = wrong.length > 1 ? `${wrong.slice(0, -1).join(", ")} and ${wrong.at(-1)}` : wrong[0];
  return `By these clocks, a signal reaches ${list} before it was sent.`;
}

export function render(): string {
  return (
    (["page", "phone"] as const).map((k) => `<svg data-frame="${k}" viewBox="0 0 ${FRAMES[k].w} ${HEIGHT}" role="img" aria-label="${LABEL}">${drawing(FRAMES[k], START)}</svg>`).join("") +
    `<label class="oc-set"><span>The other city's clock is behind by <output data-part="value">${START} µs</output></span>` +
    `<input type="range" name="behind" min="0" max="${MAX}" step="1" value="${START}" disabled /></label>` +
    `<p class="oc-foot" data-part="foot" aria-live="polite">${footText(START)}</p>`
  );
}
