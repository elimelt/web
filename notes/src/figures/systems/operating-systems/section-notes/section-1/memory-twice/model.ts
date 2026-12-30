// The memory of words.c around line 3, with the addresses gdb printed in
// section-1-experiments/words.txt. Only w changes.
export interface Moment { s: string; w: string; arg: string }

export const HELLO = '600a';
export const CLASS = '6004';
export const W = 'ec78';

export const BEFORE: Moment = { s: HELLO, w: HELLO, arg: W };
export const AFTER: Moment = { s: HELLO, w: CLASS, arg: W };

/** What the recorded session says of the same variables. */
export function recorded(text: string): { before: Moment; after: Moment; strings: Record<string, string> } {
  const end = (hex: string) => hex.slice(-4);
  const shown = [...text.matchAll(/^\$\d+ = .*?0x([0-9a-f]+)(?: "(\w+)")?$/gm)];
  const [wBefore, wAt, throughArg, wAfter, sAfter] = shown.map((m) => end(m[1]));
  const arg = end(text.match(/^change \(s=0x([0-9a-f]+)\)/m)![1]);
  if (wAt !== arg || throughArg !== wBefore) throw new Error('the argument is not the address of w');
  const strings = Object.fromEntries(shown.filter((m) => m[2]).map((m) => [end(m[1]), m[2]]));
  return { before: { s: sAfter, w: wBefore, arg }, after: { s: sAfter, w: wAfter, arg }, strings };
}
