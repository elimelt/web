// A block of time in a lane, placed in percent so that it keeps its shape at
// every width.

const f = (x: number): string => String(Math.round(x * 1000) / 1000);

export const block = (cls: string, from: number, to: number, window: number, text = ""): string =>
  `<i class="${cls}" style="left:${f((from / window) * 100)}%;width:${f(((to - from) / window) * 100)}%">${text}</i>`;
