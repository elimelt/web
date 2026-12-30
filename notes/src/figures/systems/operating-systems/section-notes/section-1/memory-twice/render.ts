import { CLASS, HELLO, W, type Moment } from './model.ts';

const text = (x: number, y: number, s: string, cls = '') => `<text x="${x}" y="${y}" class="${cls}">${s}</text>`;
const box = (x: number, y: number, w: number, s: string, cls = '') =>
  `<rect class="mt-box ${cls}" x="${x}" y="${y}" width="${w}" height="28" rx="2"/>${text(x + w / 2, y + 19, s, 'mt-mid mt-mono')}`;
const arrow = (x1: number, y1: number, x2: number, y2: number, cls = '') => {
  const d = Math.hypot(x2 - x1, y2 - y1), [ux, uy] = [(x2 - x1) / d, (y2 - y1) / d];
  const [bx, by] = [x2 - 8 * ux, y2 - 8 * uy];
  const p = (n: number) => n.toFixed(1);
  return `<g class="mt-arrow ${cls}"><path d="M${x1},${y1} L${p(bx)},${p(by)}"/><path class="mt-head" d="M${x2},${y2} L${p(bx - 4 * uy)},${p(by + 4 * ux)} L${p(bx + 4 * uy)},${p(by - 4 * ux)} Z"/></g>`;
};

/** One moment. A box that differs from `was` is marked. */
export function render(now: Moment, was: Moment): string {
  const isNew = now.w !== was.w ? 'mt-new' : '';
  const row = (to: string) => (to === HELLO ? 45 : 129);
  return [
    `<rect class="mt-frame" x="1" y="26" width="154" height="106" rx="4"/>`,
    `<rect class="mt-frame" x="1" y="162" width="154" height="46" rx="4"/>`,
    text(1, 18, 'main', 'mt-name'), text(1, 154, 'change', 'mt-name'),
    text(208, 18, 'strings', 'mt-name'),
    text(20, 54, 's', 'mt-mono'), box(42, 35, 76, `…${now.s}`),
    text(20, 96, 'w', 'mt-mono'), box(42, 77, 76, `…${now.w}`, isNew),
    text(88, 122, `at …${W}`, 'mt-at'),
    text(20, 190, 's', 'mt-mono'), box(42, 171, 76, `…${now.arg}`),
    box(208, 35, 76, '"hello"'), text(246, 78, `at …${HELLO}`, 'mt-at mt-mid'),
    box(208, 115, 76, '"class"'), text(246, 158, `at …${CLASS}`, 'mt-at mt-mid'),
    arrow(118, 45, 206, 45),
    arrow(118, 91, 206, now.w === HELLO ? 55 : row(now.w), isNew),
    arrow(80, 171, 80, 107),
  ].join('');
}
