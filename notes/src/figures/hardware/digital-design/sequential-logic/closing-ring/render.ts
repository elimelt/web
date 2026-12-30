// Markup for the ClosingRing figure: the schematic at one moment, and the
// four waves it comes from. Orange is D's new value, grey the old one.
import { FROM, LATEST, TO, UNIT, freshAt, inside, outcome, run, valueAt, type Net, type Run } from "./model.ts";

export const START = { x: -1.5 * UNIT, t: UNIT };
const W = 420;
const LEFT = 62;
const X = (t: number) => LEFT + ((t - FROM) / (TO - FROM)) * (W - LEFT - 10);
const n = (v: number) => String(+v.toFixed(2));
export const pct = (t: number) => n((X(t) / W) * 100);
const cls = (fresh: boolean) => (fresh ? "cr-new" : "cr-old");

// ---- The schematic. Each ring: a door, two inverters, a wire back.
const Y = 58;
const BACK = 112;
const GATE = 36;

const wire = (r: Run, t: number, net: Net, d: string) => `<path class="cr-wire ${cls(freshAt(r, net, t))}" d="${d}"/>`;

/** An inverter whose triangle fills from the left with whatever is passing. */
function inverter(r: Run, t: number, net: Net, x: number): string {
  const h = (f: number) => 15 * (1 - f);
  const w = GATE - 8;
  const slices = inside(r, net, t)
    .map((p) => `<path class="${cls(p.fresh)}" d="M${n(x + p.a * w)} ${n(Y - h(p.a))}L${n(x + p.b * w)} ${n(Y - h(p.b))}V${n(Y + h(p.b))}L${n(x + p.a * w)} ${n(Y + h(p.a))}Z"/>`)
    .join("");
  return `${slices}<path class="cr-line" d="M${x} ${Y - 15}L${x + w} ${Y}L${x} ${Y + 15}Z"/><circle class="cr-line cr-bubble" cx="${x + w + 3.5}" cy="${Y}" r="3.5"/>`;
}

/** A door: an arm from the pivot to the way in, or to the ring's own end. */
function door(r: Run, t: number, net: Net, x: number, onRing: boolean): string {
  const y0 = onRing ? Y + 28 : Y;
  const px = x + GATE;
  const at = (f: number) => `${n(x + 3 + f * (GATE - 3))} ${n(y0 + f * (Y - y0))}`;
  const arm = inside(r, net, t)
    .map((p) => `<path class="cr-arm ${cls(p.fresh)}" d="M${at(p.a)}L${at(p.b)}"/>`)
    .join("");
  return `${arm}<circle class="cr-line cr-dot" cx="${x}" cy="${Y}" r="3"/><circle class="cr-line cr-dot" cx="${x}" cy="${Y + 28}" r="3"/><circle class="cr-line cr-dot" cx="${px}" cy="${Y}" r="3"/>`;
}

function ring(r: Run, t: number, x: number, nets: [Net, Net, Net, Net], onRing: boolean, name: string): string {
  const [input, a, b, out] = nets;
  const g1 = x + GATE + 14;
  const g2 = g1 + GATE + 10;
  const end = g2 + GATE + 10;
  return `${wire(r, t, a, `M${x + GATE + 3} ${Y}H${g1}`)}${wire(r, t, b, `M${g1 + GATE - 1} ${Y}H${g2}`)}
${wire(r, t, out, `M${g2 + GATE - 1} ${Y}H${end}V${BACK}H${x - 12}V${Y + 28}H${x - 3}`)}
${door(r, t, input, x, onRing)}${inverter(r, t, a, g1)}${inverter(r, t, b, g2)}
<text x="${(x + end) / 2 + 8}" y="${BACK - 9}" text-anchor="middle">${name}</text>`;
}

export function scene(r: Run, t: number): string {
  const clk = valueAt(r.clk, t) === 1;
  const shut = valueAt(r.shut, t) === 1;
  const x1 = 44;
  const x2 = 236;
  const end1 = x1 + 3 * GATE + 34;
  const end2 = x2 + 3 * GATE + 34;
  /** The clock's line to a door, which ends on the arm; the first has an inverter in it. */
  const lead = (x: number, open: boolean, inverted: boolean) => {
    const cx = x + GATE / 2 + 2;
    const y = open ? Y : Y + 12;
    const gate = inverted ? `<path class="cr-line" d="M${cx - 6} 17H${cx + 6}L${cx} 28Z"/><circle class="cr-line cr-bubble" cx="${cx}" cy="30.5" r="2.5"/>` : "";
    return `<path class="cr-clock" d="M${cx} 9V${inverted ? 17 : y - 4}${inverted ? `M${cx} 33V${y - 4}` : ""}"/>${gate}<text x="${cx + 10}" y="28" class="cr-door">${open ? "transparent" : "closed"}</text>`;
  };
  return `<svg viewBox="0 0 ${W} 122" role="img" aria-label="First latch ${shut ? "closed" : "transparent"}, second latch ${clk ? "transparent" : "closed"}">
<path class="cr-clock" d="M57 9H${x2 + GATE / 2 + 2}"/>
<text x="0" y="13">Clock = ${clk ? 1 : 0}</text>
${lead(x1, !shut, true)}${lead(x2, clk, false)}
${wire(r, t, "d", `M16 ${Y}H${x1 - 3}`)}<text x="2" y="${Y + 4}" class="cr-name">D</text>
${wire(r, t, "mf", `M${end1} ${Y}H${x2 - 3}`)}
${ring(r, t, x1, ["in1", "m", "mi", "mf"], shut, "first latch")}
${ring(r, t, x2, ["in2", "s", "si", "sf"], !clk, "second latch")}
${wire(r, t, "sf", `M${end2} ${Y}H${W - 20}`)}<text x="${W - 15}" y="${Y + 4}" class="cr-name">Q</text>
</svg>`;
}

// ---- The waves.
function wave(r: Run, net: Net, name: string, t: number): string {
  const w = r[net];
  const y = (v: number) => (v ? 5 : 21);
  const cuts = [FROM, ...w.at.filter((c) => c > FROM && c < TO), TO];
  const parts = cuts.slice(1).map((b, i) => {
    const v = valueAt(w, cuts[i]);
    const edge = i ? `<path class="cr-edge" d="M${n(X(cuts[i]))} 5V21"/>` : "";
    return `${edge}<path class="cr-level ${net === "clk" ? "cr-ink" : cls(v === 1)}" d="M${n(X(cuts[i]))} ${y(v)}H${n(X(b))}"/>`;
  });
  return `<svg viewBox="0 0 ${W} 26" aria-hidden="true"><path class="cr-tick" d="M${n(X(0))} 0V26"/><path class="cr-now" d="M${n(X(t))} 0V26"/><text x="0" y="17">${name}</text>${parts.join("")}</svg>`;
}

const axis = (t: number): string => {
  const ticks = Array.from({ length: 9 }, (_, i) => -4 + 2 * i).map((u) => `<text x="${n(X(u * UNIT))}" y="12" text-anchor="middle">${u < 0 ? `−${-u}` : u}</text>`);
  return `<svg viewBox="0 0 ${W} 16" aria-hidden="true">${ticks.join("")}<path class="cr-now" d="M${n(X(t))} 0V2"/></svg>`;
};

export const waves = (r: Run, t: number) => ({
  top: wave(r, "clk", "Clock", t) + wave(r, "d", "D", t),
  rest: wave(r, "mf", "First latch", t) + wave(r, "sf", "Q", t) + axis(t),
});

const units = (v: number) => `${v} ${v === 1 ? "gate delay" : "gate delays"}`;

export function readout(r: Run): string {
  const x = r.d.at[0] / UNIT;
  const when = x === 0 ? "D changes on the clock edge" : `D changes ${units(Math.abs(x))} ${x < 0 ? "before" : "after"} the edge`;
  const o = outcome(r);
  if (o.kind === "old") return `${when}. Q keeps the <b>old</b> value.`;
  if (o.kind === "never") return `${when}. Q <b>never settles</b>.`;
  return `${when}. Q has the new value ${units(o.at)} after it${o.kind === "late" ? `, <b>${+(o.at - 3).toFixed(2)} later</b> than usual` : ", <b>on time</b>"}.`;
}

export function render(): string {
  const r = run(START.x);
  const w = waves(r, START.t);
  return `<div data-part="scene">${scene(r, START.t)}</div>
<div class="cr-row"><button type="button" name="play" disabled>Play</button><input type="range" name="t" aria-label="Moment drawn above, in gate delays after the clock edge" min="${FROM / UNIT}" max="${TO / UNIT}" step="0.25" value="${START.t / UNIT}" style="--from:${pct(FROM)}%;--to:${pct(TO)}%" disabled></div>
<div data-part="top">${w.top}</div>
<div class="cr-row"><span class="cr-label">Move D</span><input type="range" name="x" aria-label="When D changes, in gate delays after the clock edge" min="${FROM / UNIT}" max="${LATEST / UNIT}" step="0.25" value="${START.x / UNIT}" style="--from:${pct(FROM)}%;--to:${pct(LATEST)}%" disabled></div>
<div data-part="rest">${w.rest}</div>
<p class="cr-readout" data-part="readout" aria-live="polite">${readout(r)}</p>
<p class="cr-key"><i class="cr-new"></i> D’s new value <i class="cr-old"></i> the old value <span>Time in gate delays after the clock edge. The upper slider picks the moment drawn above.</span></p>`;
}
