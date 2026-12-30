import { DEPTHS, nearest, soonest, seek, SPAN, START, TURN, TURNS, waiting, type Arm, type Served, type State } from './model.ts';

// Requests a second with that many always waiting: io-experiments/disk_orders.json.
export const RATES: Record<number, { nearest: number; soonest: number }> = {
  1: { nearest: 76, soonest: 76 },
  8: { nearest: 114, soonest: 127 },
  64: { nearest: 154, soonest: 216 },
};

export const x = (t: number): string => `${((100 * t) / SPAN).toFixed(2)}%`;
export const y = (track: number): string => `${(3 + 94 * track).toFixed(2)}%`;
const ms = (v: number): string => `${v.toFixed(1)} ms`;

/** Everything left of this curve is too early: the arm can't have got there. */
function tooEarly(arm: Arm): string {
  const at = (track: number) => `${((100 * Math.min(SPAN, arm.t + seek(arm.track, track))) / SPAN).toFixed(2)} ${(3 + 94 * track).toFixed(2)}`;
  const tracks = Array.from({ length: 101 }, (_, i) => i / 100).filter((v) => Math.abs(v - arm.track) > 0.006);
  const edge = [...tracks.filter((v) => v < arm.track), arm.track, ...tracks.filter((v) => v > arm.track)].map(at);
  return `<svg class="reach" viewBox="0 0 100 100" preserveAspectRatio="none"><path class="early" d="M0 0L${edge[0].split(' ')[0]} 0L${edge.join('L')}L${edge.at(-1)!.split(' ')[0]} 100L0 100Z"/><path class="edge" vector-effect="non-scaling-stroke" d="M${edge.join('L')}"/></svg>`;
}

const line = (cls: string, x1: number, y1: number, x2: number, y2: number): string =>
  `<line class="${cls}" x1="${x(x1)}" y1="${y(y1)}" x2="${x(x2)}" y2="${y(y2)}"/>`;

function way(cls: string, arm: Arm, track: number, s: Served): string {
  const there = arm.t + s.seek;
  return line(`${cls} move`, arm.t, arm.track, there, track) + line(`${cls} idle`, there, track, arm.t + s.total, track);
}

function label(cls: string, words: string, arm: Arm, track: number, s: Served, above: boolean): string {
  const t = arm.t + s.total;
  const side = t > SPAN * 0.62 ? 'left' : 'right';
  return `<span class="tag ${cls} ${side} ${above ? 'above' : 'below'}" style="left:${x(t)};top:${y(track)}">${words}</span>`;
}

export function plot({ arm, depth }: State): string {
  const reads = waiting(depth);
  const [n, s] = [nearest(arm, reads), soonest(arm, reads)];
  const same = n.read === s.read;
  const dots = reads.flatMap((r, i) =>
    Array.from({ length: TURNS }, (_, k) => {
      const t = (k + r.angle) * TURN;
      const hit = (v: Served) => v.read === i && Math.abs(arm.t + v.total - t) < 1e-6;
      const cls = hit(s) ? 'soon' : hit(n) ? 'by-track' : t < arm.t + seek(arm.track, r.track) - 1e-9 ? 'gone' : '';
      return `<circle class="${cls}" cx="${x(t)}" cy="${y(r.track)}" r="${cls === 'soon' || cls === 'by-track' ? 6 : depth > 8 ? 2.5 : 4}"/>`;
    }),
  );
  const [nt, st] = [reads[n.read].track, reads[s.read].track];
  return `${tooEarly(arm)}<svg class="reads">${Array.from({ length: TURNS - 1 }, (_, k) => `<line class="turn" x1="${x((k + 1) * TURN)}" y1="0" x2="${x((k + 1) * TURN)}" y2="100%"/>`).join('')}${
    depth > 8 ? '' : reads.map((r) => `<line class="track" x1="0" x2="100%" y1="${y(r.track)}" y2="${y(r.track)}"/>`).join('')
  }${same ? '' : way('by-track', arm, nt, n)}${way('soon', arm, st, s)}${dots.join('')}</svg>${
    same ? label('soon', `nearest and first, ${ms(s.total)}`, arm, st, s, true) : label('by-track', `nearest, ${ms(n.total)}`, arm, nt, n, nt < st) + label('soon', `first, ${ms(s.total)}`, arm, st, s, st < nt)
  }`;
}

export function says({ arm, depth }: State): string {
  const reads = waiting(depth);
  const [n, s] = [nearest(arm, reads), soonest(arm, reads)];
  const row = (cls: string, what: string, v: Served) =>
    `<tr class="${cls}"><th scope="row">${what}</th><td>${ms(v.seek)}</td><td>${ms(v.wait)}</td><td>${ms(v.total)}</td></tr>`;
  return `<table><thead><tr><td></td><th scope="col">moving</th><th scope="col">waiting</th><th scope="col">in all</th></tr></thead><tbody>${row('by-track', 'nearest track', n)}${row('soon', 'first to come round', s)}</tbody></table>`;
}

export const rate = (depth: number): string => {
  const r = RATES[depth];
  return depth === 1
    ? `With one read waiting there is nothing to choose: ${r.soonest} reads a second.`
    : `Kept at ${depth} waiting, the drive does ${r.nearest} reads a second by nearest track, ${r.soonest} by first to come round.`;
};

export const spoken = ({ arm }: State): string => `track ${Math.round(arm.track * 100)} of 100, free at ${ms(arm.t)}`;

export function render(state: State = START): string {
  return `<div class="plane"><p class="up" aria-hidden="true">outer track</p><div class="view" data-part="plane"><div data-part="plot">${plot(state)}</div><div class="arm" data-part="arm" role="slider" tabindex="0" aria-label="The arm: up and down change its track, left and right the moment it is free" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(state.arm.track * 100)}" aria-valuetext="${spoken(state)}" style="left:${x(state.arm.t)};top:${y(state.arm.track)}"><i></i><span>arm</span></div></div><p class="up" aria-hidden="true">inner track</p><div class="turns" aria-hidden="true">${Array.from({ length: TURNS }, (_, k) => `<span>${k === 0 ? 'one turn, 8.3 ms' : k === TURNS - 1 ? 'time' : ''}</span>`).join('')}</div></div>
<div class="below"><div data-part="says" aria-live="polite">${says(state)}</div><div class="depth"><fieldset><legend>Reads waiting</legend>${DEPTHS.map(
    (d) => `<label><input type="radio" name="depth" value="${d}"${d === state.depth ? ' checked' : ''} disabled> ${d}</label>`,
  ).join('')}</fieldset><p data-part="rate">${rate(state.depth)}</p></div></div>`;
}
