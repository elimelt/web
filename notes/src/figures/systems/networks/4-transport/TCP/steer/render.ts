// Markup for the steering figure: the window over a minute, the path it is
// steering by, what the ACKs say about the round trip, and a score per driver.

import { FIRST_PATH, MAX_WINDOW, QUEUE, SECONDS, Sender, TICK, TRIP, score, type Driver, type Path, type Point, type Score } from "./model.ts";

/** Drawing units; the page stretches them to the figure's width. */
export const W = 600;
export const H = 260;
export const H2 = 56;
/** Longest round trip drawn, in seconds. */
export const LONGEST = 0.25;

const f = (x: number): string => x.toFixed(1);
export const x = (t: number): number => (t / SECONDS) * W;
export const y = (packets: number): number => H - (Math.min(packets, MAX_WINDOW) / MAX_WINDOW) * H;

/** The path: what fits on it, and what waits in the queue. */
export function pathSvg(path: Path): string {
  const { full, low, from, to } = path;
  const steps: [number, number, number][] = [[0, from, full * TRIP], [from, to, low * TRIP], [to, SECONDS, full * TRIP]];
  const box = (c: string, a: number, b: number, bottom: number, top: number) => `<rect class="${c}" x="${f(x(a))}" y="${f(y(top))}" width="${f(x(b) - x(a))}" height="${f(y(bottom) - y(top))}"/>`;
  return steps.map(([a, b, p]) => box("st-fits", a, b, 0, p) + box("st-queue", a, b, p, p + QUEUE)).join("");
}
export const pathWords = ({ full, low, from, to }: Path): string => `This path holds ${Math.round(full * TRIP)} packets and queues ${QUEUE} more. From second ${from} to ${to}, another transfer leaves room for only ${Math.round(low * TRIP)}.`;
/** Where each band's name goes, at the right end of the drawing. */
export const nameTops = (path: Path): string[] => [150, path.full * TRIP + 90, 720].map((p) => `${f((y(p) / H) * 100)}%`);

export function traceSvg(points: Point[]): string {
  if (!points.length) return "";
  const line = points.map((p, i) => `${i ? "L" : "M"}${f(x((i + 1) * TICK))},${f(y(p.window))}`).join("");
  const lost = points.map((p, i) => (p.lost ? `M${f(x((i + 1) * TICK))},${f(y(p.window) - 26)}v20` : "")).join("");
  return `<path class="st-lost" d="${lost}"/><path class="st-line" d="${line}"/>`;
}

export function tripSvg(points: Point[]): string {
  if (!points.length) return "";
  const at = (p: Point) => f(H2 - (Math.min(Math.max(p.trip - TRIP, 0), LONGEST - TRIP) / (LONGEST - TRIP)) * H2);
  return `<path class="st-wait" d="M0,${H2}${points.map((p, i) => `L${f(x((i + 1) * TICK))},${at(p)}`).join("")}V${H2}Z"/>`;
}

/** What the reader is told while driving. The clock waits for the first move. */
export const HOW = "Drag up and down in the drawing, or hold ↑ and ↓. The clock starts when you do. Use the link, and don't lose packets.";
export function coach(moved: boolean, points: Point[]): string {
  if (!moved) return HOW;
  const recent = points.slice(-10);
  const lost = recent.reduce((n, p) => n + p.lost, 0);
  return `Last round trip ${Math.round((recent.at(-1)?.trip ?? TRIP) * 1000)} ms. ${lost ? `${lost.toLocaleString("en-US")} packets lost in the last second.` : "Nothing lost in the last second."}`;
}

export const NAMES: Record<Driver, string> = { reno: "Reno", cubic: "CUBIC", hand: "You" };
export const cells = (s: Score | null): string[] => (s ? [`${Math.round(s.share * 100)}%`, s.lost.toLocaleString("en-US"), `${(s.delay * 1000).toFixed(s.delay < 0.00995 ? 1 : 0)} ms`] : ["–", "–", "–"]);

function boardRow(d: Driver, s: Score | null, on: boolean): string {
  return `<button type="button" role="radio" aria-checked="${on}" data-driver="${d}" disabled><span class="st-name">${NAMES[d]}</span>${cells(s).map((c) => `<span data-cell>${c}</span>`).join("")}</button>`;
}

export function render(): string {
  const reno = new Sender("reno").run(SECONDS);
  const cubic = new Sender("cubic").run(SECONDS);
  const ticks = [0, 200, 400, 600, 800].map((v) => `<span style="top:${f((y(v) / H) * 100)}%">${v}</span>`).join("");
  const seconds = [0, 20, 40, 60].map((v) => `<span style="left:${f((v / SECONDS) * 100)}%">${v}${v === 60 ? " s" : ""}</span>`).join("");
  return `<div class="st-top"><p class="st-title" data-part="title">Reno's window, in packets</p><button type="button" class="st-drive" data-part="drive" disabled>Drive it yourself</button></div>
<div class="st-chart"><div class="st-ticks" aria-hidden="true">${ticks}</div>
<div class="st-plot" data-part="plot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Window over 60 seconds, against what the path holds"><g data-part="path">${pathSvg(FIRST_PATH)}</g><g data-part="trace">${traceSvg(reno.points)}</g></svg>
<div class="st-hand" data-part="hand" hidden></div>
<div class="st-names" data-part="names" aria-hidden="true">${["fits on the path", "waits in the queue", "is dropped"].map((w, i) => `<span style="top:${nameTops(FIRST_PATH)[i]}">${w}</span>`).join("")}</div></div>
<div class="st-ticks st-trip-ticks" aria-hidden="true"><span style="top:${f(((LONGEST - 0.2) / (LONGEST - TRIP)) * 100)}%">200</span><span style="top:100%">100</span></div>
<div class="st-trip"><svg viewBox="0 0 ${W} ${H2}" preserveAspectRatio="none" role="img" aria-label="Round trip time over the same minute"><g data-part="trip">${tripSvg(reno.points)}</g></svg><span class="st-trip-name">round trip, ms</span></div>
<div class="st-seconds" aria-hidden="true">${seconds}</div></div>
<p class="st-say" data-part="say" aria-live="polite">${pathWords(FIRST_PATH)} Red marks are lost packets.</p>
<div class="st-board" data-part="board" role="radiogroup" aria-label="Whose run to draw"><p class="st-heads" aria-hidden="true"><span>show the run of</span><span>of the link used</span><span>packets lost</span><span>mean wait in queue</span></p>${boardRow("reno", score(reno), true)}${boardRow("cubic", score(cubic), false)}${boardRow("hand", null, false)}</div>`;
}
