import { FLUSH, RESET, run, wrong, type Trip } from './model.ts';

// Two drawings of the same trace: wide with the names on the left, and narrow
// with each name above its row. CSS shows one of them.
interface Geometry { cell: number; left: number; row: number; above: boolean }
const WIDE: Geometry = { cell: 34, left: 104, row: 32, above: false };
const NARROW: Geometry = { cell: 21, left: 2, row: 42, above: true };
const H = 16; // height of a wave

function drawing(g: Geometry, cls: string): string {
  const x = (i: number) => g.left + i * g.cell + (i >= 8 ? 6 : 0);
  const width = x(16) + 2;
  let y = 0;
  let out = '';

  const name = (text: string, c = 'fg-name') => {
    out += g.above
      ? `<text class="${c}" x="${g.left}" y="${y - 5}">${text}</text>`
      : `<text class="${c}" x="${g.left - 12}" y="${y + H - 4}" text-anchor="end">${text}</text>`;
  };
  const wave = (bits: boolean[], cls: string) => {
    for (const from of [0, 8]) {
      let d = '';
      for (let i = from; i < from + 8; i++) {
        const level = y + (bits[i] ? 0 : H);
        d += `${i === from ? 'M' : 'L'}${x(i)} ${level}H${x(i) + g.cell}`;
      }
      out += `<path class="${cls}" d="${d}"/>`;
    }
  };

  y = 14;
  out += `<text class="fg-run" x="${x(0)}" y="${y}">first run${g.above ? ', trip' : ''}</text><text class="fg-run" x="${x(8)}" y="${y}">second run</text>`;
  y += 19;
  if (!g.above) out += `<text class="fg-name" x="${g.left - 12}" y="${y}" text-anchor="end">trip</text>`;
  for (let i = 0; i < 16; i++) out += `<text class="fg-trip" x="${x(i) + g.cell / 2}" y="${y}">${(i % 8) + 1}</text>`;
  const top = y + 8;

  const trace = run(RESET);
  y += g.above ? 32 : 18;
  name('taken?');
  wave(trace.map((t) => t.taken), 'fg-wave');

  const block = (title: string, t: Trip[]) => {
    y += g.row + (g.above ? 14 : 12);
    out += `<text class="fg-title" x="${g.above ? g.left : 0}" y="${y + (g.above ? -5 : 0)}">${title}</text>`;
    y += g.above ? 26 : 12;
    name('valid');
    wave(t.map((s) => s.valid), 'fg-wave');
    y += g.row;
    name('counter');
    for (const [i, s] of t.entries()) {
      out += `<rect class="fg-count${s.counter >= 2 ? ' fg-high' : ''}" x="${x(i) + 1}" y="${y}" width="${g.cell - 2}" height="${H}" rx="2"/>`;
      out += `<text class="fg-bits" x="${x(i) + g.cell / 2}" y="${y + H - 4}">${s.counter.toString(2).padStart(2, '0')}</text>`;
    }
    y += g.row;
    name('guess');
    for (const [i, s] of t.entries()) if (wrong(s)) out += `<rect class="fg-miss" x="${x(i)}" y="${y - 3}" width="${g.cell}" height="${H + 6}"/>`;
    wave(t.map((s) => s.guess), 'fg-wave');
    for (const [i, s] of t.entries()) if (wrong(s)) out += `<text class="fg-cross" x="${x(i) + g.cell / 2}" y="${y + H / 2 + 4}">✕</text>`;
  };
  block('After reset: 3 wrong', trace);
  block('After a flush: 2 wrong', run(FLUSH));

  const bottom = y + H + 6;
  let grid = '';
  for (let i = 0; i <= 16; i++) {
    if (i === 8) grid += `<path d="M${x(7) + g.cell} ${top}V${bottom}"/>`;
    grid += `<path d="M${x(i)} ${top}V${bottom}"/>`;
  }
  return `<svg class="${cls}" viewBox="0 0 ${width} ${bottom + 2}" role="img" aria-label="${ALT}"><g class="fg-grid">${grid}</g>${out}</svg>`;
}

const ALT = 'The branch is taken on trips 1 to 7 and not on trip 8, twice over. After reset the counter starts at 00, so the guess is wrong on trips 2, 8 and 16. After a flush it starts at 10, and the guess is wrong only on trips 8 and 16.';

export const render = () => drawing(WIDE, 'fg-wide') + drawing(NARROW, 'fg-narrow');
