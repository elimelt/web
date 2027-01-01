import { N, pick, refused, type Curve, type Data, type Mode } from "./model.ts";

/** The share at the foot of each plot, as a power of ten. */
const DECADES = { up: 5, down: 6 };
const DOWN = [0.01, 0.05, 0.1];

const pct = (p: number): string => `${Math.round(p * 100)}%`;
/** Two significant figures, as a percentage. */
export const share = (p: number): string => {
  const x = p * 100;
  if (x === 0) return "0%";
  if (x < 0.00009) return "under 0.0001%";
  return `${Number(x.toPrecision(2))}%`;
};

const timeLabel = (ms: number): string => (ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`);

function plot(d: Data, mode: Mode, R: number, W: number, width: number): string {
  const L = 62;
  const right = mode === "up" ? 12 : 82;
  const T = 26;
  const H = 230;
  const height = T + H + 46;
  const inner = width - L - right;
  const decades = DECADES[mode];
  const FLOOR = 10 ** -decades;
  const times = d.times[mode];
  const x = (t: number): number => (mode === "up" ? L + (inner * t) / 60 : L + (inner * Math.log10(Math.max(t, 1))) / 5);
  const y = (p: number): number => T + (H * -Math.log10(p)) / decades;
  const out: string[] = [];
  for (let i = 0; i <= decades; i++) {
    const p = 10 ** -i;
    out.push(`<line class="st-grid" x1="${L}" x2="${width - right}" y1="${y(p)}" y2="${y(p)}"/><text class="st-axis" x="${L - 8}" y="${y(p) + 4}" text-anchor="end">${["all", "1 in 10", "1 in 100", "1 in 10³", "1 in 10⁴", "1 in 10⁵", "1 in 10⁶"][i]}</text>`);
  }
  const ticks = mode === "up" ? [0, 20, 40, 60] : [1, 10, 100, 1000, 10000, 100000];
  for (const t of ticks) out.push(`<text class="st-axis" x="${x(t)}" y="${T + H + 18}" text-anchor="middle">${mode === "up" ? t : t >= 1000 ? `${t / 1000} s` : `${t}${width > 500 || t === 1 ? " ms" : ""}`}</text>`);
  out.push(`<text class="st-axis" x="${L + inner / 2}" y="${T + H + 38}" text-anchor="middle">${mode === "up" ? "milliseconds" : "time"} after the write is acknowledged</text>`);
  out.push(`<text class="st-axis" x="0" y="12">reads that miss the write</text>`);

  const curves = pick(d, mode, R, W);
  let drawn = 0;
  const ends: { y: number; text: string }[] = [];
  curves.forEach((c) => {
    const pts: [number, number][] = [];
    const [times, stale] = until60(d.times[mode], c.stale, mode);
    const segments: string[][] = [[]];
    stale.forEach((p, i) => {
      if ((mode === "down" && times[i] < 1)) return;
      const inside = p >= FLOOR;
      const prev = i ? stale[i - 1] : 0;
      const cur = segments[segments.length - 1];
      const at = (tt: number) => `${x(tt).toFixed(1)},${(T + H).toFixed(1)}`;
      if (inside) {
        // Come up from the floor where the line crosses it.
        if (!cur.length && i && prev > 0 && prev < FLOOR) cur.push(at(cross(times[i - 1], prev, times[i], p, mode, FLOOR)));
        cur.push(`${x(times[i]).toFixed(1)},${y(p).toFixed(1)}`);
        pts.push([x(times[i]), y(p)]);
      } else if (cur.length) {
        cur.push(at(p > 0 ? cross(times[i - 1], prev, times[i], p, mode, FLOOR) : times[i]));
        segments.push([]);
      }
    });
    const lines = segments.filter((s) => s.length > 1);
    if (!lines.length) return;
    drawn++;
    out.push(...lines.map((s) => `<polyline class="st-line st-${c.disk}" points="${s.join(" ")}"/>`));
    if (mode === "up") {
      const [px, py] = pts[Math.min(pts.length - 1, Math.floor(pts.length * (c.disk === "ssd" ? 0.6 : 0.55)))];
      out.push(`<text class="st-label" x="${px + 9}" y="${py - 3}">${c.disk === "ssd" ? "SSD" : "spinning disk"}</text>`);
    } else if (c.stale[c.stale.length - 1] >= FLOOR) ends.push({ y: y(c.stale[c.stale.length - 1]), text: `${pct(c.down)} down` });
  });
  ends.sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => {
    if (i && e.y - ends[i - 1].y < 15) e.y = ends[i - 1].y + 15;
    out.push(`<text class="st-label" x="${width - right + 7}" y="${e.y + 4}">${e.text}</text>`);
  });
  if (!drawn)
    out.push(`<text class="st-none" x="${L + inner / 2}" y="${T + H / 2}" text-anchor="middle">${mode === "up" ? `No read misses it: ${W} + ${R} is more than ${N}.` : "Under 1 in a million throughout."}</text>`);
  return `<svg class="${width < 500 ? "st-narrow" : "st-wide"}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${describe(curves, times, mode)}">${out.join("")}</svg>`;
}

/** The first plot ends at 60 ms, between two simulated times. */
function until60(times: number[], stale: number[], mode: Mode): [number[], number[]] {
  if (mode === "down") return [times, stale];
  const k = times.findIndex((t) => t > 60);
  const f = (60 - times[k - 1]) / (times[k] - times[k - 1]);
  const at60 = stale[k] > 0 ? stale[k - 1] ** (1 - f) * stale[k] ** f : 0;
  return [[...times.slice(0, k), 60], [...stale.slice(0, k), at60]];
}

function cross(t0: number, p0: number, t1: number, p1: number, mode: Mode, FLOOR: number): number {
  const f = (Math.log(p0) - Math.log(FLOOR)) / (Math.log(p0) - Math.log(p1));
  if (mode === "up") return t0 + f * (t1 - t0);
  const [a, b] = [Math.log(Math.max(t0, 1)), Math.log(Math.max(t1, 1))];
  return Math.exp(a + f * (b - a));
}

function describe(curves: Curve[], times: number[], mode: Mode): string {
  return curves
    .map((c) => `${mode === "up" ? c.disk : `${pct(c.down)} of nodes down`}: ${share(c.stale[0])} of reads miss the write at once, ${share(c.stale[c.stale.length - 1])} after ${timeLabel(times[times.length - 1])}`)
    .join(". ");
}

export function table(d: Data, mode: Mode, R: number, W: number): string {
  if (mode === "up") {
    const [disk, ssd] = pick(d, "up", R, W);
    const row = (name: string, a?: number, b?: number) => `<tr><th scope="row">${name}</th><td>${a!.toFixed(1)} ms</td><td>${b!.toFixed(1)} ms</td></tr>`;
    return `<table><thead><tr><th scope="col">1 in 1,000 takes longer than</th><th scope="col">disk</th><th scope="col">SSD</th></tr></thead><tbody>${row(`a write, ${W} of 3`, disk.writeP999, ssd.writeP999)}${row(`a read, ${R} of 3`, disk.readP999, ssd.readP999)}</tbody></table>`;
  }
  const curves = pick(d, "down", R, W);
  const last = curves.map((c) => c.stale[c.stale.length - 1]);
  const cells = (xs: number[]) => xs.map((p) => `<td>${share(p)}</td>`).join("");
  return `<table><thead><tr><th scope="col">Nodes down</th>${DOWN.map((f) => `<th scope="col">${pct(f)}</th>`).join("")}</tr></thead><tbody>
    <tr><th scope="row">With substitutes: reads that miss after 100 s</th>${cells(last)}</tr>
    <tr><th scope="row">Without: writes refused</th>${cells(DOWN.map((f) => refused(f, W)))}</tr></tbody></table>`;
}

export const drawing = (d: Data, mode: Mode, R: number, W: number): string => plot(d, mode, R, W, 350) + plot(d, mode, R, W, 656);

export function render(d: Data, mode: Mode, R: number, W: number): string {
  const choice = (id: "W" | "R", words: string, value: number) => `<div class="st-choice" role="group" aria-label="${words}"><span>${words}</span>${[1, 2, 3]
    .map((k) => `<button type="button" disabled data-set="${id}" data-value="${k}" aria-pressed="${k === value}" aria-label="${words} ${k}">${k}</button>`)
    .join("")}</div>`;
  return `<div class="st-choices">${choice("W", "A write waits for", W)}${choice("R", "A read waits for", R)}</div>
  <div data-part="plot">${drawing(d, mode, R, W)}</div>
  <div data-part="table">${table(d, mode, R, W)}</div>`;
}
