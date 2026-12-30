import { at, disk, px, py, share, slept, type Row } from './model.ts';

const pc = (v: number): string => `${v.toFixed(2)}%`;
const us = (v: number): string => (v < 1000 ? `${Math.round(v)} µs` : `${(v / 1000).toFixed(1)} ms`);
const spot = (r: Row, x = r.wait): string => `left:${pc(px(x))};top:${pc(py(share(r)))}`;

export function render(): string {
  const marks: [Row, string, string][] = [
    [at(4), 'above', '<b>4 µs</b> nothing'],
    [at(35), 'left', `<b>35 µs</b> ${us(at(35).other[0])} of ${us(at(35).each[0])}`],
    [at(13200), 'under', '<b>13.2 ms</b> nearly all of it'],
  ];
  const grid = [0, 0.5, 1].map((v) => `<line class="grid" x1="0" x2="100%" y1="${pc(py(v))}" y2="${pc(py(v))}"/>`).join('');
  const lines = slept.slice(1).map((r, i) => `<line class="curve" x1="${pc(px(slept[i].wait))}" y1="${pc(py(share(slept[i])))}" x2="${pc(px(r.wait))}" y2="${pc(py(share(r)))}"/>`).join('');
  const dots = slept.map((r) => `<circle cx="${pc(px(r.wait))}" cy="${pc(py(share(r)))}" r="${marks.some(([m]) => m === r) ? 6 : 3}"/>`).join('');
  const real = disk.answer[0];
  const xs: [number, string][] = [[2, '2 µs'], [10, '10 µs'], [100, '100 µs'], [1000, '1 ms'], [10000, '10 ms']];
  return `<p class="axis">share of the time that went to the other program</p>
<div class="view"><svg aria-hidden="true">${grid}${lines}${dots}<circle class="real" cx="${pc(px(real))}" cy="${pc(py(share(disk)))}" r="6"/></svg>${[0, 0.5, 1].map((v) => `<span class="y" style="top:${pc(py(v))}">${v * 100}%</span>`).join('')}${marks.map(([r, side, words]) => `<span class="mark ${side}" style="${spot(r)}">${words}</span>`).join('')}<span class="mark right real" style="${spot(disk, real)}"><b>a real 4 KiB read</b> ${us(disk.other[0])} of ${us(disk.each[0])}</span></div>
<div class="x" aria-hidden="true">${xs.map(([v, w]) => `<span style="left:${pc(px(v))}">${w}</span>`).join('')}</div>
<p class="axis right">length of the wait</p>`;
}
