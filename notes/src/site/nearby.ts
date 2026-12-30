// The small graph beside each page, drawn when the site is built. A note shows
// the notes it is linked with, and faintly the ones those lead on to. A folder
// shows its own part of the map, and the front page all of it.
import { notesMap, outlines, type Hue, type NotesMap } from "./map.ts";

const W = 240, H = 184;
const text = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const hued = (h: Hue): string => `class="hued" style="--l:${h.light};--d:${h.dark}"`;

export interface Nearby { svg: string; count: number; from: { url: string; title: string }[] }

let web: { at: Map<string, number>; to: Set<number>[]; from: Set<number>[] } | undefined;
function lines(map: NotesMap) {
  if (web) return web;
  web = { at: new Map(map.places.map((p, i) => [p.url, i])), to: map.places.map(() => new Set<number>()), from: map.places.map(() => new Set<number>()) };
  for (const [a, b] of map.links) web.to[a].add(b), web.from[b].add(a);
  return web;
}

export function nearby(url: string): Nearby | undefined {
  const map = notesMap();
  const { at, to, from } = lines(map);
  const me = at.get(url);
  if (me === undefined) return undefined;
  const around = (i: number): number[] => [...new Set([...to[i], ...from[i]])].sort((a, b) => a - b);
  const near = around(me);
  const back = [...from[me]].sort((a, b) => a - b).map((i) => ({ url: map.places[i].url, title: map.places[i].title }));
  if (!near.length) return { svg: "", count: 0, from: back };

  // Each neighbour starts in the direction in which it lies on the map.
  const here = map.places[me];
  const dots = near.map((i) => {
    const p = map.places[i], a = Math.atan2(p.y - here.y, p.x - here.x);
    return { i, x: 60 * Math.cos(a), y: 46 * Math.sin(a) };
  });
  const joined = dots.flatMap((p, k) => dots.slice(k + 1).filter((q) => to[p.i].has(q.i) || to[q.i].has(p.i)).map((q) => [p, q] as const));
  for (let step = 0; step < 260; step++) {
    for (const [p, q] of joined) {
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, f = (d - 34) * 0.012;
      p.x += (dx / d) * f, p.y += (dy / d) * f, q.x -= (dx / d) * f, q.y -= (dy / d) * f;
    }
    dots.forEach((p, k) => {
      for (const q of dots.slice(k + 1)) {
        const dx = q.x - p.x || 0.01, dy = q.y - p.y || 0.01, d = Math.hypot(dx, dy), gap = map.places[p.i].region === map.places[q.i].region ? 27 : 38;
        if (d < gap) p.x -= (dx / d) * (gap - d) * 0.3, p.y -= (dy / d) * (gap - d) * 0.3, q.x += (dx / d) * (gap - d) * 0.3, q.y += (dy / d) * (gap - d) * 0.3;
      }
      const d = Math.hypot(p.x, p.y * 1.25) || 1, want = Math.max(44, Math.min(78, d));
      p.x *= 1 + ((want - d) / d) * 0.25, p.y *= 1 + ((want - d) / d) * 0.25;
    });
  }

  // One step further out: up to three each, fanned away from the middle.
  const taken = new Set([me, ...near]);
  const beyond = dots.flatMap((p) => {
    const next = around(p.i).filter((i) => !taken.has(i)).slice(0, 3);
    next.forEach((i) => taken.add(i));
    const out = Math.atan2(p.y, p.x);
    return next.map((_, k) => ({ p, x: p.x + 27 * Math.cos(out + (k - (next.length - 1) / 2) * 0.75), y: p.y + 27 * Math.sin(out + (k - (next.length - 1) / 2) * 0.75) }));
  });

  // Fit the box, with room at its edge for a dot and its ground.
  const all = [{ x: 0, y: 0 }, ...dots, ...beyond];
  const pad = 13;
  const [x0, x1, y0, y1] = [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x)), Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y))];
  const kx = Math.min(1.15, (W - 2 * pad) / (x1 - x0 || 1)), ky = Math.min(1.15, (H - 2 * pad) / (y1 - y0 || 1));
  const X = (x: number) => Math.round((W / 2 + (x - (x0 + x1) / 2) * kx) * 10) / 10, Y = (y: number) => Math.round((H / 2 + (y - (y0 + y1) / 2) * ky) * 10) / 10;

  const regions = [...new Set([here.region, ...dots.map((p) => map.places[p.i].region)])];
  const standing = [{ x: X(0), y: Y(0), i: me }, ...dots.map((p) => ({ x: X(p.x), y: Y(p.y), i: p.i }))];
  const ground = outlines(standing, standing.map((s) => regions.indexOf(map.places[s.i].region)), regions.length, W, H, 15, [0.34, 0.85]);
  const line = (a: { x: number; y: number }, b: { x: number; y: number }) => `M${X(a.x)} ${Y(a.y)}L${X(b.x)} ${Y(b.y)}`;
  const middle = { x: 0, y: 0 };
  const svg = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
${regions.map((r, k) => `<g ${hued(map.regions[r].hue)}>${ground[k].map((d) => `<path class="ground" d="${d}"/>`).join("")}</g>`).join("")}
<path class="far" d="${beyond.map((b) => line(b.p, b)).join("")}"/><path class="far dots" d="${beyond.map((b) => `M${X(b.x)} ${Y(b.y)}h0`).join("")}"/>
<path class="cross" d="${joined.map(([p, q]) => line(p, q)).join("")}"/><path class="spokes" d="${dots.map((p) => line(middle, p)).join("")}"/>
${dots.map((p) => { const n = map.places[p.i]; return `<a ${hued(map.regions[n.region].hue)} href="${n.url}" tabindex="-1" data-name="${text(n.title)}"><circle class="hit" cx="${X(p.x)}" cy="${Y(p.y)}" r="12"/><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${Math.round(n.r * 0.72 * 10) / 10}"/></a>`; }).join("")}
<g ${hued(map.regions[here.region].hue)}><circle class="ring" cx="${X(0)}" cy="${Y(0)}" r="9"/><circle class="me" cx="${X(0)}" cy="${Y(0)}" r="5.2"/></g></svg>`;
  return { svg, count: near.length, from: back };
}

/** A folder's part of the map; "/" is the whole of it. */
export function area(folder: string): Nearby | undefined {
  const map = notesMap();
  const mine = map.places.map((p) => p.url.startsWith(folder));
  const own = map.places.filter((_, i) => mine[i]);
  if (!own.length) return undefined;
  let [x0, x1, y0, y1] = [Math.min(...own.map((p) => p.x)), Math.max(...own.map((p) => p.x)), Math.min(...own.map((p) => p.y)), Math.max(...own.map((p) => p.y))];
  if (folder === "/") [x0, x1, y0, y1] = [40, map.width - 40, 40, map.height - 40];
  // Never closer than a section, and always the shape of the box.
  let w = Math.max(300, x1 - x0 + 110), h = Math.max(230, y1 - y0 + 110);
  if (w / h > W / H) h = (w * H) / W;
  else w = (h * W) / H;
  const left = Math.round((x0 + x1 - w) / 2), top = Math.round((y0 + y1 - h) / 2);
  const inside = (p: { x: number; y: number }) => p.x > left - 20 && p.x < left + w + 20 && p.y > top - 20 && p.y < top + h + 20;
  const size = w / W;
  const svg = `<svg class="area${folder === "/" ? " whole" : ""}" viewBox="${left} ${top} ${Math.round(w)} ${Math.round(h)}" style="--size:${size.toFixed(2)}" aria-hidden="true">
${map.regions.map((r, k) => {
    const dots = map.places.filter((p) => p.region === k && inside(p));
    if (!dots.length) return "";
    const live = map.places.some((p, i) => p.region === k && mine[i]);
    const dot = (list: typeof dots, cls: string) => (list.length ? `<path class="${cls}" d="${list.map((p) => `M${p.x} ${p.y}h0`).join("")}"/>` : "");
    return `<g ${hued(r.hue)}${live ? "" : ' opacity="0.45"'}>${r.shape.slice(0, live ? 3 : 1).map((d) => `<path class="ground" d="${d}"/>`).join("")}${dot(dots.filter((p) => !p.url.startsWith(folder)), "dots faint")}${dot(dots.filter((p) => p.url.startsWith(folder)), "dots")}</g>`;
  }).join("")}</svg>`;
  return { svg, count: own.length, from: [] };
}

/** The whole map with its names, for the front page. Each section leads to its own page. */
export function overview(): { svg: string; count: number; sections: number } {
  const map = notesMap();
  const [left, top, w, h] = [36, 10, map.width - 72, map.height - 46];
  // Names as on /graph/: on the border above a section, or below it where another name is in the way.
  const taken: [number, number, number, number][] = [];
  const names = map.regions.map((r, k) => ({ r, k })).sort((a, b) => b.r.size - a.r.size).map(({ r, k }) => {
    const px = Math.round(17 + Math.sqrt(r.size) * 1.65), half = r.name.length * px * 0.245 + 5;
    const foot = Math.max(...map.places.filter((p) => p.region === k).map((p) => p.y));
    const free = [0, -18, 18, -36, 36, -54, 54, -72, 72].flatMap((by) => [r.y - 34, foot + 40].map((y) => {
      const x = Math.min(left + w - half, Math.max(left + half, r.x + by));
      return { x, y, box: [x - half, y - px * 0.75, x + half, y + px * 0.45] as [number, number, number, number] };
    })).map((s) => ({ ...s, bad: taken.reduce((n, o) => n + Math.max(0, Math.min(s.box[2], o[2]) - Math.max(s.box[0], o[0])) * Math.max(0, Math.min(s.box[3], o[3]) - Math.max(s.box[1], o[1])), Math.max(0, top - s.box[1]) * 100 + Math.abs(s.x - r.x) * 2 + 70 * map.places.filter((p) => p.x > s.box[0] - 4 && p.x < s.box[2] + 4 && p.y > s.box[1] - 4 && p.y < s.box[3] + 4).length) }))
      .reduce((a, b) => (b.bad < a.bad ? b : a));
    taken.push(free.box);
    return { k, text: `<text x="${Math.round(free.x)}" y="${Math.round(free.y + px * 0.3)}" font-size="${px}">${text(r.name)}</text>` };
  });
  const name = new Map(names.map((n) => [n.k, n.text]));
  const svg = `<svg viewBox="${left} ${top} ${w} ${h}" role="group" aria-label="Map of the notes">
${map.regions.map((r, k) => {
    const dots = map.places.filter((p) => p.region === k);
    const at = (list: typeof dots) => list.map((p) => `M${p.x} ${p.y}h0`).join("");
    return `<a ${hued(r.hue)} href="${r.url}" tabindex="-1" aria-hidden="true">${r.shape.slice(0, 3).map((d) => `<path class="ground" d="${d}"/>`).join("")}<path class="dots" d="${at(dots.filter((p) => p.r < 6.5))}"/><path class="dots big" d="${at(dots.filter((p) => p.r >= 6.5))}"/></a>`;
  }).join("\n")}
<g class="names" aria-hidden="true">${map.regions.map((_, k) => name.get(k)).join("")}</g></svg>`;
  return { svg, count: map.places.length, sections: map.regions.length };
}
