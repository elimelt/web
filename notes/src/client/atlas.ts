// Draws the map of the notes on a canvas. Nothing here knows about the page, so
// the same code can draw a picture elsewhere.
import type { NotesMap } from "../site/map.ts";

export interface View { x: number; y: number; k: number }
export interface Theme { dark: boolean; ink: string; quiet: string; paper: string; sans: string; serif: string }
export interface Scene {
  view: View;
  width: number;
  height: number;
  /** Zoom at which the whole map fits. */
  fit: number;
  /** The note everything else steps back for, and how far it has done so, 0 to 1. */
  focus: number;
  chosen: number;
  lit: number;
  /** Notes to keep in full colour, when a subject is picked. */
  only: Set<number> | null;
  /** Small, without room for names of notes. */
  plain: boolean;
}

export interface Atlas { draw(ctx: CanvasRenderingContext2D, scene: Scene, theme: Theme): void; near(i: number): number[]; size(i: number, k: number): number }

/** The same map on its side, for a window that is taller than wide. */
export function turn(map: NotesMap): NotesMap {
  const places = map.places.map((p) => ({ ...p, x: p.y, y: p.x }));
  const regions = map.regions.map((r, i) => {
    const own = places.filter((p) => p.region === i);
    return { ...r, x: own.reduce((s, p) => s + p.x, 0) / own.length, y: Math.min(...own.map((p) => p.y)) };
  });
  return { ...map, width: map.height, height: map.width, places, regions, turned: true };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function atlas(map: NotesMap, Path: typeof Path2D = Path2D): Atlas {
  const { places, regions } = map;
  const shapes = regions.map((r) => r.shape.map((d) => {
    const path = new Path(d);
    if (!map.turned) return path;
    const side = new Path();
    side.addPath(path, { a: 0, b: 1, c: 1, d: 0, e: 0, f: 0 });
    return side;
  }));
  const around = places.map(() => new Set<number>());
  for (const [a, b] of map.links) around[a].add(b), around[b].add(a);
  const near = around.map((s) => [...s]);

  /** A link inside a region is straight; one between two runs by way of both, so that such links gather. */
  const lay = (path: Path2D, a: number, b: number): void => {
    const p = places[a], q = places[b];
    path.moveTo(p.x, p.y);
    if (p.region === q.region) return path.lineTo(q.x, q.y);
    const c = centre[p.region], d = centre[q.region], pull = 0.42;
    path.bezierCurveTo(lerp(lerp(p.x, q.x, 1 / 3), c.x, pull), lerp(lerp(p.y, q.y, 1 / 3), c.y, pull), lerp(lerp(p.x, q.x, 2 / 3), d.x, pull), lerp(lerp(p.y, q.y, 2 / 3), d.y, pull), q.x, q.y);
  };
  const centre = regions.map((_, r) => {
    const own = places.filter((p) => p.region === r);
    return { x: own.reduce((s, p) => s + p.x, 0) / own.length, y: own.reduce((s, p) => s + p.y, 0) / own.length, foot: Math.max(...own.map((p) => p.y)) };
  });
  const within = regions.map(() => new Path());
  const between = new Path();
  near.forEach((list, a) => list.forEach((b) => a < b && lay(places[a].region === places[b].region ? within[places[a].region] : between, a, b)));

  const size = (i: number, k: number): number => places[i].r * (0.36 + 0.64 * k);
  // The best linked notes get their names first.
  const order = places.map((_, i) => i).sort((a, b) => near[b].length - near[a].length || a - b);

  /** A title in at most two lines. */
  const lines = new Map<string, string[]>();
  const fold = (title: string): string[] => {
    let out = lines.get(title);
    if (out) return out;
    out = [title];
    if (title.length > 26) {
      const cuts = [...title.matchAll(/ /g)].map((m) => m.index);
      const cut = cuts.sort((a, b) => Math.abs(a - Math.min(title.length / 2, 26)) - Math.abs(b - Math.min(title.length / 2, 26)))[0];
      if (cut) out = [title.slice(0, cut), title.slice(cut + 1)];
      if (out[1]?.length > 30) out[1] = `${out[1].slice(0, 29).replace(/[\s,:]+\S*$/, "")}…`;
    }
    lines.set(title, out);
    return out;
  };

  type Box = [number, number, number, number];
  const clash = (list: Box[], b: Box): boolean => list.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);

  function draw(ctx: CanvasRenderingContext2D, s: Scene, t: Theme): void {
    const { view: { x, y, k }, lit } = s;
    const colour = (r: number): string => (t.dark ? regions[r].hue.dark : regions[r].hue.light);
    const X = (i: number): number => places[i].x * k + x, Y = (i: number): number => places[i].y * k + y;
    const shown = new Set<number>(s.focus >= 0 ? [s.focus, ...near[s.focus]] : []);
    const full = (i: number): number => (s.only && !s.only.has(i) ? 0.14 : 1) * (s.focus >= 0 && !shown.has(i) ? lerp(1, 0.22, lit) : 1);
    const live = regions.map((_, r) => (!s.only ? 1 : places.some((p, i) => p.region === r && s.only!.has(i)) ? 1 : 0.22));

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    const back = s.focus >= 0 ? lerp(1, 0.55, lit) : 1;
    regions.forEach((_, r) => {
      ctx.fillStyle = ctx.strokeStyle = colour(r);
      shapes[r].forEach((p, level) => {
        ctx.globalAlpha = (t.dark ? 0.095 : 0.075) * live[r] * back;
        ctx.fill(p);
        ctx.globalAlpha = (level ? 0.14 : 0.36) * live[r] * back;
        ctx.lineWidth = (level ? 0.7 : 1) / k;
        ctx.stroke(p);
      });
    });
    const calm = s.focus >= 0 ? lerp(1, 0.18, lit) : 1;
    ctx.lineWidth = 0.8 / k;
    ctx.strokeStyle = t.quiet;
    ctx.globalAlpha = (t.dark ? 0.2 : 0.17) * calm * (s.only ? 0.35 : 1);
    ctx.stroke(between);
    regions.forEach((_, r) => {
      ctx.strokeStyle = colour(r);
      ctx.globalAlpha = 0.36 * calm * live[r];
      ctx.stroke(within[r]);
    });
    if (s.focus >= 0) {
      ctx.globalAlpha = 0.85 * lit;
      ctx.lineWidth = 1.5 / k;
      for (const i of near[s.focus]) {
        const path = new Path();
        lay(path, s.focus, i);
        ctx.strokeStyle = colour(places[i].region);
        ctx.stroke(path);
      }
    }
    ctx.restore();

    ctx.lineWidth = 1.4;
    ctx.strokeStyle = t.paper;
    const dot = (i: number, grow = 1) => {
      const px = X(i), py = Y(i);
      if (px < -30 || py < -30 || px > s.width + 30 || py > s.height + 30) return;
      ctx.beginPath();
      ctx.arc(px, py, size(i, k) * grow, 0, 7);
      ctx.fillStyle = colour(places[i].region);
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.globalAlpha = full(i);
      ctx.fill();
    };
    places.forEach((_, i) => i !== s.focus && dot(i));
    if (s.focus >= 0) {
      const r = size(s.focus, k) + 4.5 * lit;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(X(s.focus), Y(s.focus), r, 0, 7);
      ctx.fillStyle = t.paper;
      ctx.fill();
      ctx.strokeStyle = colour(places[s.focus].region);
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.strokeStyle = t.paper;
      ctx.lineWidth = 1.4;
      dot(s.focus);
    }

    // ---- Names. Each is placed where it covers no other, the weightiest first.
    const taken: Box[] = [];
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const write = (words: string[], cx: number, top: number, px: number, font: string, ink: string, alpha: number, halo: number, force = false): boolean => {
      ctx.font = font;
      const w = Math.max(...words.map((l) => ctx.measureText(l).width)), h = words.length * px * 1.2;
      const box: Box = [cx - w / 2 - 3, top - 1, cx + w / 2 + 3, top + h + 1];
      if (!force && clash(taken, box)) return false;
      taken.push(box);
      if (box[2] < 0 || box[0] > s.width || box[3] < 0 || box[1] > s.height) return true;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = t.paper;
      ctx.lineWidth = halo;
      words.forEach((l, i) => ctx.strokeText(l, cx, top + (i + 0.5) * px * 1.2));
      ctx.fillStyle = ink;
      words.forEach((l, i) => ctx.fillText(l, cx, top + (i + 0.5) * px * 1.2));
      return true;
    };
    const title = (i: number, weight: number, alpha: number, force = false) => {
      const px = weight > 500 ? 13.5 : 12;
      const font = `${weight} ${px}px ${t.sans}`, words = fold((i !== s.focus && places[i].name) || places[i].title), r = size(i, k) + (i === s.focus ? 6 : 3);
      const h = words.length * px * 1.2;
      write(words, X(i), Y(i) + r, px, font, t.ink, alpha, 4) || write(words, X(i), Y(i) - r - h, px, font, t.ink, alpha, 4, force);
    };
    if (s.focus >= 0 && lit > 0) {
      // The lit notes themselves stay uncovered.
      for (const i of shown) {
        const r = size(i, k) + (i === s.focus ? 5 : -1);
        taken.push([X(i) - r, Y(i) - r, X(i) + r, Y(i) + r]);
      }
      title(s.focus, 600, lit, true);
      if (!s.plain) for (const i of order) if (shown.has(i) && i !== s.focus) title(i, 400, lit);
    }
    // Regions are named from afar, notes from near by.
    const zoom = k / s.fit;
    const far = (s.focus >= 0 ? lerp(1, 0.3, lit) : 1) * Math.max(0, Math.min(1, (4.6 - zoom) / 1.4));
    if (far > 0) {
      regions.map((r, i) => ({ r, i })).sort((a, b) => b.r.size - a.r.size).forEach(({ r, i }) => {
        const px = Math.max(11, Math.round((10.5 + Math.sqrt(r.size) * 1.45) * Math.min(1.35, Math.max(0.7, 0.5 + 0.62 * k)) * 2) / 2);
        const font = `italic 400 ${px}px ${t.serif}`;
        ctx.font = font;
        const half = ctx.measureText(r.name).width / 2 + 6, cx = r.x * k + x;
        const at = cx > 0 && cx < s.width ? Math.min(s.width - half, Math.max(half, cx)) : cx;
        // On the border above the region, where it breaks the line, or else on the one below.
        for (const edge of [r.y - 33, centre[i].foot + 33]) if (write([r.name], at, edge * k + y - px * 0.6, px, font, t.ink, far * live[i], 5.5)) break;
      });
    }
    const close = Math.max(0, Math.min(1, (k - 1.25) / 0.35));
    if (close > 0 && !s.plain) for (const i of order) if (!shown.has(i)) title(i, 400, close * (s.focus >= 0 ? lerp(0.86, 0.25, lit) : 0.86) * (s.only && !s.only.has(i) ? 0.2 : 1));
    ctx.globalAlpha = 1;
  }
  return { draw, near: (i) => near[i], size };
}
