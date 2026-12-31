import type { Chord, Key } from './harmony.js';
import { spell } from './harmony.js';

// Outlines from Bravura, © Steinberg Media Technologies, under the SIL Open
// Font License 1.1 (scripts.sil.org/OFL). Eight units are one space of the staff.
const TREBLE = 'M12 -13.3C12 -13.7 12 -13.7 12.2 -13.9C12.7 -14.4 13.4 -15 14 -15.7C16.7 -18.7 18.3 -22.5 18.3 -26.1C18.3 -28.9 17.5 -31.6 16.2 -33.5C15.7 -34.2 14.9 -35.1 14.6 -35.1C14.1 -35.1 13.1 -34.3 12.5 -33.6C10.1 -31 9.3 -27 9.3 -23.6C9.3 -21.8 9.6 -19.7 9.8 -18.4C9.9 -18 9.9 -18 9.5 -17.6C7.5 -15.9 5.2 -14 3.6 -11.9C1.4 -9.2 0 -6.2 0 -2.8C0 2.8 3.8 8.1 11.6 8.1C12.4 8.1 13.2 8 13.9 7.9C14.2 7.8 14.3 7.8 14.3 8.2C14.7 10.3 15.2 13.1 15.2 14.6C15.2 19.3 12 19.9 10.1 19.9C8.4 19.9 7.6 19.4 7.6 19C7.6 18.8 7.8 18.7 8.6 18.4C9.6 18.1 10.7 17.3 10.7 15.4C10.7 13.7 9.6 12.2 7.6 12.2C5.5 12.2 4.2 13.9 4.2 15.8C4.2 17.9 5.5 21.1 10.3 21.1C12.4 21.1 16.6 20.1 16.6 14.7C16.6 12.8 16 9.8 15.7 7.8C15.6 7.4 15.6 7.5 16.1 7.3C19.3 6 21.5 3.3 21.5 -0.4C21.5 -4.4 18.5 -8.1 13.8 -8.1C12.9 -8.1 12.9 -8.1 12.8 -8.6ZM15 -30.2C16.1 -30.2 17 -29.3 17 -27.6C17 -25.3 15.9 -23.3 13.4 -20.8C12.9 -20.3 12.1 -19.6 11.4 -18.9C11.2 -18.7 11 -18.8 11 -19.2C10.8 -20 10.8 -21.1 10.8 -22.1C10.8 -27.1 13.1 -30.2 15 -30.2ZM11.6 -8.4C11.6 -7.8 11.6 -7.8 11.1 -7.6C8.3 -6.7 6.4 -4.1 6.4 -1.4C6.4 1.5 7.9 3.5 10.1 4.3C10.4 4.4 10.8 4.4 11 4.4C11.2 4.4 11.4 4.3 11.4 4.1C11.4 3.9 11.1 3.8 10.9 3.7C9.5 3.1 8.6 1.7 8.6 0.3C8.6 -1.6 9.8 -2.9 11.8 -3.5C12.3 -3.6 12.4 -3.6 12.4 -3.2L14 6.3C14.1 6.7 14 6.7 13.6 6.8C13.1 6.8 12.4 6.9 11.8 6.9C6.2 6.9 2.6 3.8 2.6 -0.6C2.6 -2.5 2.9 -5.1 5.5 -8.1C7.5 -10.2 8.9 -11.4 10.4 -12.6C10.8 -12.9 10.8 -12.8 10.9 -12.5ZM13.8 -3.3C13.7 -3.7 13.7 -3.8 14.1 -3.7C16.7 -3.5 18.8 -1.3 18.8 1.5C18.8 3.5 17.6 5.1 15.8 6C15.5 6.2 15.4 6.2 15.3 5.8Z';
const BASS = 'M8.1 -8.4C2.5 -8.4 0 -4.3 0 -1.2C0 1.3 1.3 3.5 3.9 3.5C6 3.5 7.3 2.1 7.3 0.1C7.3 -1.9 5.8 -3.2 4.3 -3.2C3.4 -3.2 3.1 -3 2.7 -3C2.2 -3 2.1 -3.2 2.1 -3.6C2.1 -4.8 4.1 -7.2 7.3 -7.2C10.7 -7.2 12.2 -3.8 12.2 1.2C12.2 4.5 11.5 8.3 9.5 11.4C7.6 14.4 4.3 17.1 0.3 19.4C0 19.5 -0.2 19.7 -0.2 19.9C-0.2 20.1 0 20.3 0.3 20.3C0.4 20.3 0.6 20.3 0.8 20.2C5.1 18.1 9.2 15.6 12.5 12C15.3 9 17 5.1 17 0.9C17 -4.7 13.6 -8.4 8.1 -8.4ZM20.1 -5.8C19.1 -5.8 18.4 -5 18.4 -4C18.4 -3 19.1 -2.2 20.1 -2.2C21.1 -2.2 21.9 -3 21.9 -4C21.9 -5 21.1 -5.8 20.1 -5.8ZM20.2 2.3C19.2 2.3 18.4 3 18.4 4C18.4 5 19.2 5.7 20.2 5.7C21.2 5.7 21.9 5 21.9 4C21.9 3 21.2 2.3 20.2 2.3Z';
const WHOLE = 'M6.9 -4C2.7 -4 0 -2.2 0 -0.1C0 2.1 1.8 4 6.6 4C11.8 4 13.5 2.2 13.5 -0.1C13.5 -2.3 9.9 -4 6.9 -4ZM3.6 -2C3.9 -3.1 5.1 -3.3 6.1 -3.3C8.3 -3.3 10 -0.9 10 1C10 1.2 10 1.4 10 1.6C9.8 2.4 9.4 2.9 8.6 3.1C8.3 3.2 7.9 3.3 7.6 3.3C7.3 3.3 7 3.2 6.8 3.1C6.2 3 5.7 2.7 5.2 2.3C5 2.1 4.8 1.9 4.6 1.6C3.9 0.9 3.5 -0.2 3.5 -1.2C3.5 -1.5 3.5 -1.8 3.6 -2Z';
const FLAT = 'M0.4 5.4C0.5 5.6 0.6 5.6 0.7 5.6C0.8 5.6 0.9 5.5 0.9 5.5C1.8 5 2.6 4.1 3.4 3.6C6.2 1.6 7.2 -0.4 7.2 -1.8C7.2 -3.6 5.8 -4.8 4.4 -4.9C4.1 -4.9 3.9 -4.9 3.7 -4.8C3.3 -4.7 2.9 -4.6 2.6 -4.4C2.4 -4.2 2 -3.9 1.9 -3.9C1.8 -3.9 1.8 -3.9 1.7 -3.9C1.5 -4 1.4 -4.3 1.4 -4.5C1.4 -5.2 1.6 -12.9 1.6 -13.5C1.6 -13.9 1.3 -14 1 -14C0.5 -14 0 -13.7 0 -13.2C0 -13.2 0.1 5.1 0.4 5.4ZM1.5 2.6C1.5 2.6 1.4 0.7 1.4 -0.6C1.4 -1.1 1.4 -1.5 1.5 -1.6C1.6 -2 2.4 -2.7 2.9 -3C3.2 -3.1 3.5 -3.2 3.7 -3.2C4 -3.2 4.3 -3.1 4.5 -2.8C4.8 -2.5 5 -2 5 -1.3C5 -0.8 4.9 -0.1 4.5 0.6C4.1 1.3 3.1 2.4 2.2 3C2 3 2 3.1 1.9 3.1C1.6 3.1 1.5 2.8 1.5 2.6Z';
const SHARP = 'M7.6 -3.8C7.8 -3.9 8 -4.1 8 -4.3V-6.6C8 -6.8 7.9 -6.8 7.7 -6.8C7.7 -6.8 7.6 -6.8 7.6 -6.8C7.6 -6.8 6.9 -6.6 6.8 -6.5C6.6 -6.5 6.3 -6.7 6.3 -6.9V-10.8C6.3 -11 6.1 -11.2 5.9 -11.2C5.6 -11.2 5.4 -11 5.4 -10.8V-6.7C5.3 -6.4 5.2 -6 5 -5.8C4.6 -5.5 3.5 -5.1 2.9 -5C2.7 -5 2.6 -5.3 2.6 -5.6V-9.4C2.6 -9.6 2.3 -9.8 2.1 -9.8C1.8 -9.8 1.6 -9.6 1.6 -9.4V-5.1C1.6 -4.7 1.4 -4.4 1.2 -4.3C1 -4.2 0.4 -3.9 0.4 -3.9C0.2 -3.8 0 -3.6 0 -3.4V-1.1C0 -0.9 0.1 -0.8 0.3 -0.8C0.3 -0.8 0.4 -0.9 0.4 -0.9C0.4 -0.9 0.9 -1.1 1.1 -1.2C1.1 -1.2 1.2 -1.2 1.2 -1.2C1.4 -1.2 1.6 -0.9 1.6 -0.6V2.5C1.6 2.9 1.4 3.2 1.2 3.3C1.1 3.3 0.4 3.6 0.4 3.6C0.2 3.7 0 3.9 0 4.1V6.4C0 6.6 0.1 6.7 0.3 6.7C0.3 6.7 0.4 6.7 0.4 6.7C0.4 6.7 0.8 6.5 1.1 6.4C1.2 6.3 1.2 6.3 1.2 6.3C1.4 6.3 1.6 6.7 1.6 6.8V10.8C1.6 11 1.8 11.1 2 11.1C2.3 11.1 2.6 11 2.6 10.8V6.3C2.6 5.9 2.7 5.7 2.9 5.6L4.8 4.8C4.9 4.8 4.9 4.8 5 4.8C5.2 4.8 5.4 5.2 5.4 5.4V9.4C5.4 9.6 5.6 9.7 5.8 9.7C6.1 9.7 6.3 9.6 6.3 9.4V4.8C6.3 4.6 6.5 4.2 6.7 4.1C6.9 4 7.6 3.7 7.6 3.7C7.8 3.6 8 3.4 8 3.2V0.9C8 0.8 7.9 0.7 7.7 0.7C7.7 0.7 7.6 0.7 7.6 0.7L6.8 1C6.6 1 6.3 0.8 6.3 0.4V-2.5C6.3 -2.8 6.5 -3.4 6.8 -3.5ZM5.4 1.4C5.2 2.1 3.7 2.7 2.9 2.7C2.8 2.7 2.6 2.7 2.6 2.6C2.5 2.4 2.5 1.7 2.5 1C2.5 0 2.5 -1.2 2.6 -1.4C2.6 -2 4.1 -2.6 4.9 -2.6C5.1 -2.6 5.3 -2.6 5.4 -2.4C5.4 -2.3 5.5 -1.5 5.5 -0.6C5.5 0.3 5.4 1.2 5.4 1.4Z';

const WIDTH = 190;
const TOP = 34; // The top line of the treble staff.
const GAP = 34; // Between the staves.
const NATURALS = [0, 2, 4, 5, 7, 9, 11];

/** A chord on the grand staff, spelled by its own name and written for the reader's instrument. */
export function drawStaff(svg: SVGSVGElement, chord: Chord | null, notes: number[], transpose: number, key: Key) {
  // Written pitch, in the octave that stays closest to the sounding one.
  const up = transpose > 6 ? transpose - 12 : transpose;
  const parts: string[] = [];
  const line = (x1: number, x2: number, y: number) => parts.push(`<path class="line" d="M${x1} ${y}H${x2}"/>`);
  const bassTop = TOP + 32 + GAP;
  for (let i = 0; i < 5; i++) { line(0, WIDTH, TOP + i * 8); line(0, WIDTH, bassTop + i * 8); }
  parts.push(`<path class="line" d="M0 ${TOP}V${bassTop + 32}M${WIDTH} ${TOP}V${bassTop + 32}"/>`);
  parts.push(`<path transform="translate(9 ${TOP + 24})" d="${TREBLE}"/><path transform="translate(9 ${bassTop + 8})" d="${BASS}"/>`);

  const placed = [...new Set(notes)].sort((a, b) => a - b).map((midi) => {
    const written = midi + up;
    const { letter, sharps } = spell(chord ? chord.spellNote(((midi % 12) + 12) % 12, transpose, key) : ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][((written % 12) + 12) % 12]);
    const octave = Math.round((written - sharps - NATURALS[letter]) / 12) - 1;
    const step = (octave - 4) * 7 + letter; // Steps above middle C.
    const treble = midi >= 60;
    // Middle C hangs a ledger line off whichever staff the note belongs to.
    const y = (treble ? TOP + 40 : bassTop - 8) - step * 4;
    return { step, sharps, treble, y };
  });

  const x = 104;
  let lastMark: { y: number; column: number } | null = null;
  let aside = false;
  placed.forEach((note, i) => {
    const below = placed[i - 1];
    aside = !!below && below.treble === note.treble && note.step - below.step <= 1 && !aside;
    const at = x + (aside ? 12.5 : 0);
    const first = note.treble ? TOP + 40 : bassTop + 40;
    for (let y = first; y <= note.y; y += 8) line(at - 4, at + 17.5, y);
    for (let y = note.treble ? TOP - 8 : bassTop - 8; y >= note.y; y -= 8) line(at - 4, at + 17.5, y);
    parts.push(`<path transform="translate(${at} ${note.y})" d="${WHOLE}"/>`);
    if (note.sharps) {
      const column: number = lastMark && Math.abs(lastMark.y - note.y) < 22 ? (lastMark.column + 1) % 3 : 0;
      parts.push(`<path transform="translate(${x - 13 - column * 10} ${note.y})" d="${note.sharps > 0 ? SHARP : FLAT}"/>`);
      lastMark = { y: note.y, column };
    }
  });
  svg.setAttribute('viewBox', `-1 -6 ${WIDTH + 2} ${bassTop + 32 + 34}`);
  svg.innerHTML = parts.join('');
}

