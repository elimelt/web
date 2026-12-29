import { BOOM, copyBits, nameBits, REGISTERS, XIANGSHAN } from './model.ts';

export const PITCH = 3.5;
const GAP = 6;
const TALL = REGISTERS * PITCH;
/** The example: renames since the copy that XiangShan goes back to. */
export const SINCE = 40;

const boom = BOOM.Giga;
const n = (x: number) => x.toLocaleString('en-US');
const r1 = (x: number) => +x.toFixed(1);

function drawing(cls: string, width: number, perRow: number): string {
  const narrow = perRow < boom.copies;
  let out = '';
  let y = 0;
  const pid = (c: string) => `mc-${cls}-${c}`;
  const pattern = (c: string) =>
    `<pattern id="${pid(c)}" width="${PITCH}" height="${PITCH}" patternUnits="userSpaceOnUse"><rect class="mc-${c}" width="${PITCH - 0.8}" height="${PITCH - 0.8}"/></pattern>`;
  const table = (x: number, top: number, bits: number, c: string) => {
    out += `<g transform="translate(${r1(x)} ${r1(top)})"><rect class="mc-table" fill="url(#${pid(c)})" width="${bits * PITCH}" height="${TALL}"/></g>`;
  };
  const text = (x: number, at: number, s: string, c = '') => {
    out += `<text class="${c}" x="${r1(x)}" y="${r1(at)}">${s}</text>`;
  };

  // BOOM
  const b = nameBits(boom.physical);
  text(0, 14, `BOOM, largest preset: ${boom.window} instructions in flight`, 'mc-title');
  text(0, 31, `${boom.copies} copies × ${REGISTERS} registers × ${b} bits = ${n(copyBits(boom))} bits`);
  y = 44;
  const used = 13;
  for (let i = 0; i < boom.copies; i++) {
    const x = (i % perRow) * (b * PITCH + GAP);
    const top = y + Math.floor(i / perRow) * (TALL + GAP);
    table(x, top, b, i === used ? 'used' : 'kept');
    if (i === used) {
      const under = y + Math.ceil(boom.copies / perRow) * (TALL + GAP);
      out += `<path class="mc-tick" d="M${x + (b * PITCH) / 2} ${top + TALL + 2}V${r1(under + 3)}"/>`;
      text(narrow ? 0 : x - 60, under + 16, "this branch's copy goes back in one cycle", 'mc-say');
    }
  }
  y += Math.ceil(boom.copies / perRow) * (TALL + GAP) + 46;

  // XiangShan
  const xs = XIANGSHAN;
  const w = nameBits(xs.physical);
  text(0, y, `XiangShan, default: ${xs.window} instructions in flight`, 'mc-title');
  text(0, y + 17, `${xs.copies} copies × ${REGISTERS} registers × ${w} bits = ${n(copyBits(xs))} bits`);
  y += 30;
  for (let i = 0; i < xs.copies; i++) table(i * (w * PITCH + GAP), y, w, i === 2 ? 'used' : 'kept');
  const arch = xs.copies * (w * PITCH + GAP) + 10;
  table(arch, y, w, 'arch');
  text(arch - 1, y + TALL + 15, 'committed table');

  // The walk: one column of eight renames a cycle.
  const left = arch + w * PITCH + (narrow ? 34 : 56);
  const cell = TALL / xs.redonePerCycle;
  for (let i = 0; i < SINCE; i++) {
    const col = Math.floor(i / xs.redonePerCycle);
    out += `<rect class="mc-redo" x="${r1(left + col * (cell + 3))}" y="${r1(y + (i % xs.redonePerCycle) * cell)}" width="${r1(cell - 1.5)}" height="${r1(cell - 1.5)}"/>`;
  }
  const say = ['the nearest older copy goes back; if', `${SINCE} renames came after it, they are done`, `again, ${xs.redonePerCycle} a cycle: ${SINCE / xs.redonePerCycle} more cycles`];
  if (narrow) say.forEach((s, i) => text(0, y + TALL + 38 + i * 16, s, 'mc-say'));
  else say.forEach((s, i) => text(left + 5 * (cell + 3) + 16, y + TALL / 2 - 12 + i * 17, s, 'mc-say'));
  const height = y + TALL + (narrow ? 76 : 20);

  return `<svg class="mc-${cls}" viewBox="0 0 ${width} ${r1(height)}" role="img" aria-label="${ALT}"><defs>${['kept', 'used', 'arch'].map(pattern).join('')}</defs>${out}</svg>`;
}

const ALT = `One square per stored bit. BOOM's largest preset keeps 20 copies of its map table, 4,480 bits, and puts one back in a cycle. XiangShan keeps four copies, 1,024 bits, beside its committed table, puts back the nearest older one and redoes the renames since, eight a cycle.`;

export const render = () => drawing('wide', 612, 20) + drawing('narrow', 330, 10);
