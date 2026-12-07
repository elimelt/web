// Shared by the chart layout tests: estimates where each <text> in a figure's
// SVG lands, so a test can check that labels stay inside the viewBox and do
// not run into each other at the font sizes the stylesheet sets for desktop
// and for phones (fig-phone).
//
// There is no browser in the test run, so widths come from a table of glyph
// advances. IBM Plex Sans, the site's body font, is within about 1% of Arial
// on average (see custom.scss); the table holds Arial's advances in 1/1000 em
// and every estimate is padded by 5%.
//
//   import { texts, overflow, overlaps } from "./svg-text.mjs";
//   const boxes = texts(svg, { "sr-tick": 20, "sr-axis": 20 }, ["sr-minor"]);

const ADVANCE = {
  " ": 278, "!": 278, '"': 355, "#": 556, "$": 556, "%": 889, "&": 667, "'": 191, "(": 333, ")": 333,
  "*": 389, "+": 584, ",": 278, "-": 333, ".": 278, "/": 278, ":": 278, ";": 278, "<": 584, "=": 584,
  ">": 584, "?": 556, "_": 556, "|": 260, "−": 584, "×": 584, "≤": 549, "≥": 549, "ρ": 578, "µ": 556,
  "–": 556, "—": 1000, "∞": 713, "’": 222, "·": 278, "\u00a0": 278, "\u202f": 200,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556, M: 833,
  N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222, k: 500, l: 222, m: 833,
  n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
};
const DIGIT = 556;
const FALLBACK = 600;
const PAD = 1.05;
/** Ascent and descent of a line of text, as fractions of the font size. */
const ASCENT = 0.75;
const DESCENT = 0.22;

export function width(text, size) {
  let w = 0;
  for (const ch of text) w += /[0-9]/.test(ch) ? DIGIT : (ADVANCE[ch] ?? FALLBACK);
  return (w / 1000) * size * PAD;
}

const decode = (s) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? m[1] : undefined;
};

/** The viewBox of the first <svg> in the markup, as [width, height]. */
export function viewBox(svg) {
  const vb = attr(svg.match(/<svg[^>]*>/)[0], "viewBox").split(/\s+/).map(Number);
  return [vb[2], vb[3]];
}

/**
 * Boxes for every <text> whose class names a key of `sizes` (the font size in
 * viewBox units the stylesheet gives that class), skipping any element with a
 * class in `hidden` (display: none at that width) and any blank label.
 * Handles text-anchor, dy, rotate(a cx cy) and translate(x y) rotate(a).
 */
export function texts(svg, sizes, hidden = []) {
  const out = [];
  for (const m of svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const tag = m[1];
    const label = decode(m[2]);
    if (!label.trim()) continue;
    const classes = (attr(tag, "class") ?? "").split(/\s+/);
    if (classes.some((c) => hidden.includes(c))) continue;
    // The last listed class with a size wins, as a later CSS rule would.
    const sized = Object.keys(sizes).filter((c) => classes.includes(c) || c === "*");
    if (!sized.length) continue;
    const size = sizes[sized[sized.length - 1]];
    let x = Number(attr(tag, "x") ?? 0);
    let y = Number(attr(tag, "y") ?? 0) + Number(attr(tag, "dy") ?? 0);
    const anchor = attr(tag, "text-anchor") ?? "start";
    const w = width(label, size);
    const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
    // Box in the text's own frame: [x0, x0 + w] by [y - ascent, y + descent].
    let box = { x1: x0, x2: x0 + w, y1: y - ASCENT * size, y2: y + DESCENT * size };
    const transform = attr(tag, "transform");
    if (transform) {
      let tx = 0;
      let ty = 0;
      const t = transform.match(/translate\(\s*([-\d.]+)[\s,]+([-\d.]+)\s*\)/);
      if (t) [tx, ty] = [Number(t[1]), Number(t[2])];
      const r = transform.match(/rotate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+)[\s,]+([-\d.]+))?\s*\)/);
      const a = r ? (Number(r[1]) * Math.PI) / 180 : 0;
      const cx = r && r[2] !== undefined ? Number(r[2]) : 0;
      const cy = r && r[3] !== undefined ? Number(r[3]) : 0;
      // translate is applied outside rotate, as in "translate(..) rotate(..)".
      const map = ([px, py]) => {
        const dx = px - cx;
        const dy = py - cy;
        return [cx + dx * Math.cos(a) - dy * Math.sin(a) + tx, cy + dx * Math.sin(a) + dy * Math.cos(a) + ty];
      };
      const corners = [
        [box.x1, box.y1],
        [box.x2, box.y1],
        [box.x1, box.y2],
        [box.x2, box.y2],
      ].map(map);
      box = {
        x1: Math.min(...corners.map((c) => c[0])),
        x2: Math.max(...corners.map((c) => c[0])),
        y1: Math.min(...corners.map((c) => c[1])),
        y2: Math.max(...corners.map((c) => c[1])),
      };
    }
    out.push({ label, size, ...box });
  }
  return out;
}

/** Labels that reach outside [0, w] by [0, h], each as a short description. */
export function overflow(boxes, [w, h]) {
  return boxes
    .filter((b) => b.x1 < 0 || b.y1 < 0 || b.x2 > w || b.y2 > h)
    .map((b) => `"${b.label}" at ${b.size}px spans x ${b.x1.toFixed(1)}..${b.x2.toFixed(1)}, y ${b.y1.toFixed(1)}..${b.y2.toFixed(1)}`);
}

/** Pairs of labels whose boxes intersect, with `gap` units of required clearance. */
export function overlaps(boxes, gap = 0) {
  const out = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.x1 < b.x2 + gap && b.x1 < a.x2 + gap && a.y1 < b.y2 + gap && b.y1 < a.y2 + gap) out.push(`"${a.label}" and "${b.label}" at ${a.size}px`);
    }
  }
  return out;
}
