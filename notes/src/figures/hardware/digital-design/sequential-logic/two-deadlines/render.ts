// Markup for the TwoDeadlines figure: one clock cycle to scale, with the
// worked example's four paths into one register. Still.

export const CELL = { setup: 1, hold: 0.5, clkToQ: 1 };
export const PERIOD = 8;
/** Arrival after the edge, in ns, made of an optional clock-to-Q and logic. */
export const PATHS = [
  { from: "register, slowest", logic: 6, reg: true },
  { from: "input, slowest", logic: 4, reg: false },
  { from: "register, fastest", logic: 2, reg: true },
  { from: "input, fastest", logic: 0.3, reg: false },
];
export const arrival = (p: { logic: number; reg: boolean }) => (p.reg ? CELL.clkToQ : 0) + p.logic;
export const maxDelay = Math.max(...PATHS.map(arrival));
export const minDelay = Math.min(...PATHS.map(arrival));

const W = 420;
const X = (ns: number) => 26 + ns * 43;
const n = (v: number) => String(+v.toFixed(2));
const TOP = 44;
const STEP = 34;

export function render(): string {
  const bottom = TOP + PATHS.length * STEP + 6;
  const zone = (a: number, b: number) => `<rect class="td-zone" x="${n(X(a))}" y="${TOP - 4}" width="${n(X(b) - X(a))}" height="${bottom - TOP + 4}"/>`;
  const rows = PATHS.map((p, i) => {
    const y = TOP + 24 + i * STEP;
    const end = X(arrival(p));
    const late = arrival(p) < CELL.hold;
    const c = late ? "td-bad" : "td-ok";
    const start = p.reg ? `<path class="td-clkq" d="M${X(0)} ${y}H${X(1)}"/>` : "";
    const sum = p.reg ? `clk-to-Q ${CELL.clkToQ} + logic ${p.logic} = ${arrival(p)} ns` : `logic ${p.logic} ns`;
    return `${start}<path class="${c}" d="M${X(p.reg ? 1 : 0)} ${y}H${n(end - (late ? 3 : 5))}"/><path class="${c} td-head" d="M${n(end - (late ? 5 : 7))} ${y - 4}L${n(end)} ${y}L${n(end - (late ? 5 : 7))} ${y + 4}Z"/><text x="${n(X(0.62))}" y="${y - 7}"${late ? ' class="td-soon"' : ""}>${p.from}: ${sum}${late ? ", violates hold" : ""}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${bottom + 30}" role="img" aria-label="One clock cycle of 8 nanoseconds. D must not change for 0.5 nanoseconds after this edge or for 1 nanosecond before the next. The slowest path arrives at 7, which just meets the setup time. The fastest arrives at 0.3, which violates the hold time.">
${zone(0, CELL.hold)}${zone(PERIOD - CELL.setup, PERIOD)}
<path class="td-clk" d="M4 30H${X(0)}V14H${X(4)}V30H${X(8)}V14H${W - 4}"/>
<path class="td-edge" d="M${X(0)} 14V${bottom}M${X(8)} 14V${bottom}"/>
<text x="${X(0)}" y="8" class="td-ink" text-anchor="middle">this edge</text><text x="${X(8)}" y="8" class="td-ink" text-anchor="middle">next edge</text>
${rows}
<text x="${X(0)}" y="${bottom + 13}" text-anchor="start">hold, 0.5 ns</text><text x="${X(8)}" y="${bottom + 13}" text-anchor="end">setup, 1 ns</text>
<text x="${X(3.75)}" y="${bottom + 13}" text-anchor="middle">D may change</text>
</svg>`;
}
