import { NAMES, type Sounding } from './synth/engine.js';

const LOW = 29;
const HIGH = 91;
const SECONDS = 11;

interface Track { name: string; touched: boolean; points: { at: number; pitch: number; level: number }[]; ended: boolean }

/**
 * A picture of the sound as it goes by: a line for each voice, as high as its
 * pitch and as thick as it is loud. Held voices bend from chord to chord,
 * struck ones start thick and thin out. Now is at the right edge.
 */
export class Threads {
  private canvas: HTMLCanvasElement;
  private pen: CanvasRenderingContext2D;
  private tracks = new Map<number, Track>();
  private bars: { at: number; name: string }[] = [];
  private labels: { pitch: number; name: string }[] = [];
  private colours = { ink: '', soft: '', rule: '', accent: '', paper: '' };
  private width = 0;
  private height = 0;
  private frame = 0;
  private latest = 0;
  private latestAt = 0;
  private moving = matchMedia('(prefers-reduced-motion: reduce)');
  private sketch: number[][] | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.pen = canvas.getContext('2d')!;
    new ResizeObserver(() => { this.fit(); this.draw(); }).observe(canvas);
    // The theme button changes the colours the lines are drawn in.
    new MutationObserver(() => { this.dye(); this.draw(); }).observe(document.documentElement, { attributeFilter: ['class'] });
    this.dye();
    this.fit();
  }

  private dye() {
    const style = getComputedStyle(this.canvas);
    const read = (name: string) => style.getPropertyValue(name).trim();
    this.colours = { ink: read('--ink'), soft: read('--ink-3'), rule: read('--rule'), accent: read('--accent'), paper: read('--paper') };
  }

  private fit() {
    const { clientWidth, clientHeight } = this.canvas;
    const scale = Math.min(2, devicePixelRatio || 1);
    this.width = clientWidth;
    this.height = clientHeight;
    this.canvas.width = Math.round(clientWidth * scale);
    this.canvas.height = Math.round(clientHeight * scale);
    this.pen.setTransform(scale, 0, 0, scale, 0, 0);
  }

  private y(pitch: number) { return this.height - 10 - (pitch - LOW) / (HIGH - LOW) * (this.height - 24); }

  /** Before anything has sounded: a faint sketch of voices moving through some chords. */
  preview(chords: number[][]) { this.sketch = chords; this.draw(); }

  /** What the engine says sounds at a moment. */
  hear(at: number, sounding: Sounding) {
    this.sketch = null;
    const heard = new Set<number>();
    for (let i = 0; i < sounding.length; i += 4) {
      const [id, name, pitch, level] = sounding.slice(i, i + 4);
      heard.add(id);
      let track = this.tracks.get(id);
      if (!track || track.ended) this.tracks.set(id, track = { name: NAMES[name], touched: id >= 1e6, points: [], ended: false });
      track.points.push({ at, pitch, level });
    }
    for (const [id, track] of this.tracks) {
      if (!heard.has(id)) track.ended = true;
      const { points } = track;
      let gone = 0;
      while (gone < points.length && points[gone].at < at - SECONDS - 1) gone++;
      if (gone) points.splice(0, gone);
      if (!points.length) this.tracks.delete(id);
    }
    while (this.bars.length && this.bars[0].at < at - SECONDS - 3) this.bars.shift();
    this.latest = at;
    this.latestAt = performance.now();
    if (!this.moving.matches && !this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  /** A chord begins: marks it, and names the voices at the edge. */
  mark(at: number, name: string, labels: { pitch: number; name: string }[]) {
    if (this.bars[this.bars.length - 1]?.name !== name) this.bars.push({ at, name });
    this.labels = labels;
    // With motion turned down, the picture changes only here.
    if (this.moving.matches) setTimeout(() => this.draw(), 700);
  }

  private tick = () => {
    this.draw();
    // Runs on until the last of the picture has left.
    this.frame = this.tracks.size && performance.now() - this.latestAt < SECONDS * 1000 ? requestAnimationFrame(this.tick) : 0;
  };

  private draw() {
    const { pen, width, height, colours } = this;
    pen.clearRect(0, 0, width, height);
    if (!width) return;
    const edge = width - 30;
    if (this.sketch) { this.drawSketch(edge); return; }
    const now = this.moving.matches ? this.latest : this.latest + Math.min(1, (performance.now() - this.latestAt) / 1000);
    const pace = edge / SECONDS;
    const x = (at: number) => edge - (now - at) * pace;

    pen.font = `400 13px ${getComputedStyle(this.canvas).fontFamily}`;
    pen.fillStyle = colours.soft;
    pen.strokeStyle = colours.rule;
    pen.lineWidth = 1;
    let clear = Infinity;
    for (const bar of [...this.bars].reverse()) {
      const at = Math.round(x(bar.at)) + 0.5;
      if (at < -80) break;
      pen.beginPath();
      pen.moveTo(at, 0);
      pen.lineTo(at, height);
      pen.stroke();
      const wide = pen.measureText(bar.name).width;
      if (at + 6 + wide < clear) pen.fillText(bar.name, at + 6, 13);
      clear = at - 4;
    }

    const order: Record<string, number> = { bass: 0, strings: 1, breath: 1, harp: 2, keys: 2 };
    for (const track of [...this.tracks.values()].sort((a, b) => order[a.name] - order[b.name])) {
      const { points, name } = track;
      if (points.length < 2) continue;
      const struck = name === 'keys' || name === 'harp';
      pen.fillStyle = track.touched ? colours.accent : struck || name === 'bass' ? colours.ink : colours.accent;
      pen.globalAlpha = name === 'bass' ? 0.5 : struck ? 0.62 : 0.75;
      const thick = (level: number) => (name === 'bass' ? 0.4 + 4 * level : struck ? 5.5 * Math.min(1, level) : 0.9 + 5 * level);
      pen.beginPath();
      points.forEach((point, i) => pen[i ? 'lineTo' : 'moveTo'](x(point.at), this.y(point.pitch) - thick(point.level) / 2));
      for (let i = points.length - 1; i >= 0; i--) pen.lineTo(x(points[i].at), this.y(points[i].pitch) + thick(points[i].level) / 2);
      pen.fill();
    }
    pen.globalAlpha = 1;
    pen.fillStyle = colours.paper;
    pen.fillRect(edge, 0, width - edge, height);
    if (performance.now() - this.latestAt < 1500) {
      pen.fillStyle = colours.soft;
      let last = Infinity;
      for (const label of this.labels) {
        const y = Math.min(this.y(label.pitch) + 4.5, last - 12);
        pen.fillText(label.name, edge + 6, y);
        last = y;
      }
    }
  }

  private drawSketch(edge: number) {
    const { pen, sketch, colours } = this;
    const each = edge / sketch!.length;
    pen.strokeStyle = colours.soft;
    pen.lineWidth = 1.25;
    pen.globalAlpha = 0.45;
    for (let voice = 0; voice < sketch![0].length; voice++) {
      pen.beginPath();
      sketch!.forEach((notes, i) => {
        const y = this.y(notes[voice]);
        const from = i * each;
        if (!i) pen.moveTo(from, y);
        else pen.bezierCurveTo(from + 5, this.y(sketch![i - 1][voice]), from + 5, y, from + 14, y);
        pen.lineTo(from + each, y);
      });
      pen.stroke();
    }
    pen.globalAlpha = 1;
  }
}
